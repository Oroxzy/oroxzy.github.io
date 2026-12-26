// Fenster „Boden bestimmen“: aus Fliessgrenze w_L und Ausrollgrenze w_P die Bodenklasse im Plastizitätsdiagramm, mit
// Rechenweg. Lädt erst beim ersten Öffnen (js/app.js loadSoilDialog). Klassierung und Werte: js/soil-classes.js.
import { L } from './i18n.js';
import { escapeHtml, readNumber } from '../shared/format.js';
import { A_LINE_FLAT, PHI_TOLERANCE, classifyPlasticity, soilClass, soilName, soilSource } from './soil-classes.js';

const IP_MAX = 60; // oberer Rand des Diagramms
const DEG = 180 / Math.PI;
const num = (v, digits = 1) => String(Math.round(v * 10 ** digits) / 10 ** digits);
const r1 = (v) => Math.round(v * 10) / 10;

// Masse des Bilds in Pixeln, für die Zeichnung und für den Klick hinein: Nullpunkt bei left und top + 60 · sy
function chartFrame(width) {
  const w = Math.round(Math.min(560, Math.max(230, width)));
  const left = 44;
  const top = 14;
  const sx = (w - left - 14) / 100;
  const sy = Math.min(4, Math.max(3.1, sx));
  return { w, h: Math.round(top + IP_MAX * sy + 42), left, top, sx, sy };
}

// Klick ins Diagramm (px, py im Bild der Breite width) → [w_L, w_P] in ganzen Prozent wie aus dem Labor; null neben den
// Feldern. Von den ganzen Zahlen rundherum gilt die nächste im angeklickten Feld: Knapp neben einer Grenze soll das
// Runden den Punkt nicht ins Nachbarfeld schieben.
export function plasticityPoint(px, py, width) {
  const { left, top, sx, sy } = chartFrame(width);
  const exact = (v) => Math.round(v * 1e6) / 1e6; // 30 soll 30 sein, nicht 29.999…
  const x = exact((px - left) / sx);
  const y = exact(IP_MAX - (py - top) / sy);
  const rim = 6; // so viele Pixel darf der Klick neben dem Rand liegen
  if (x > 100 + rim / sx || y > IP_MAX + rim / sy || y < -rim / sy || x <= y) return null;
  const wl = Math.min(100, Math.max(3, x));
  const ip = Math.max(1, Math.min(IP_MAX, wl - 2, y)); // w_P ab 2: 1 und weniger liest das Feld als Anteil
  const { key } = classifyPlasticity(wl, wl - ip);
  let best = null;
  for (const l of [Math.floor(wl), Math.ceil(wl)]) {
    for (const i of [Math.floor(ip), Math.ceil(ip)]) {
      if (l - i < 2) continue;
      const far = Math.hypot((l - wl) * sx, (i - ip) * sy) + (classifyPlasticity(l, l - i).key === key ? 0 : 1000);
      if (!best || far < best.far) best = { far, at: [l, l - i] };
    }
  }
  return best && best.at;
}

// Plastizitätsdiagramm als SVG in echten Pixeln (width = Breite am Bildschirm), damit die Schrift auch am Handy
// mindestens 11 px hat. Farben als Attribute; css/grundbauer.css färbt sie im Dunkelmodus um (Klassen z-, l-, t-).
export function plasticityChart(wl, wp, { width = 440 } = {}) {
  const { w, h, left, top, sx, sy } = chartFrame(width);
  const X = (v) => r1(left + v * sx);
  const Y = (v) => r1(top + (IP_MAX - v) * sy);
  const A = (v) => 0.73 * (v - 20);
  const COLOR = { k: '#1f2933', g: '#8793a1', w: '#ffffff', o: '#9a3412' };
  const area = (cls, fill, points) => {
    field[cls] = points.map(([x, y]) => [X(x), Y(y)]);
    return `<polygon class="z-${cls}" points="${points.map(([x, y]) => `${X(x)},${Y(y)}`).join(' ')}" fill="${fill}"/>`;
  };
  const line = (x1, y1, x2, y2, sw = 1, c = 'g') => `<line class="l-${c}" x1="${X(x1)}" y1="${Y(y1)}" x2="${X(x2)}" y2="${Y(y2)}" stroke="${COLOR[c]}" stroke-width="${sw}"/>`;
  const shown = wl > 0 && wp > 0 && wl > wp && wl <= 100;
  const ip = shown ? wl - wp : null;
  // Kürzel des Felds mit Saum in der Feldfarbe. Liegt der Punkt oder eine seiner Hilfslinien darauf, rückt es an die
  // nächste freie Stelle im eigenen Feld; ist dort keine, zählt nur der Punkt, sonst bleibt es stehen
  const field = {}; // Eckpunkte je Feld in Pixeln
  const inside = (points, px, py) => points.reduce((odd, [x1, y1], i) => {
    const [x2, y2] = points[(i + 1) % points.length];
    return (y1 > py) !== (y2 > py) && px < x1 + ((py - y1) * (x2 - x1)) / (y2 - y1) ? !odd : odd;
  }, false);
  const LABEL = [11.5, 6.5]; // halbe Breite und Höhe eines Kürzels
  const free = (px, py) => !shown || ip > IP_MAX || Math.hypot(Math.max(0, Math.abs(px - X(wl)) - LABEL[0]), Math.max(0, Math.abs(py - Y(ip)) - LABEL[1])) > 8;
  const fits = (cls, px, py) => [[-1, -1], [1, -1], [1, 1], [-1, 1]].every(([a, b]) => inside(field[cls], px + a * LABEL[0], py + b * LABEL[1]));
  // Hilfslinien des Punkts: lotrecht zur w_L-Achse, waagrecht zur I_P-Achse
  const offLines = (px, py) => !shown || ip > IP_MAX || !((Math.abs(px - X(wl)) < LABEL[0] + 1.5 && py + LABEL[1] > Y(ip)) || (Math.abs(py - Y(ip)) < LABEL[1] + 1.5 && px - LABEL[0] < X(wl)));
  const spot = (cls, px, py) => near(cls, px, py, (x, y) => free(x, y) && offLines(x, y)) || near(cls, px, py, free) || [px, py];
  const near = (cls, px, py, ok) => {
    if (ok(px, py)) return [px, py];
    if (!field[cls]) return null;
    let best = null;
    for (let dx = -60; dx <= 60; dx += 3) {
      for (let dy = -60; dy <= 60; dy += 3) {
        const far = Math.hypot(dx, dy);
        if ((!best || far < best.far) && ok(px + dx, py + dy) && fits(cls, px + dx, py + dy)) best = { far, at: [px + dx, py + dy] };
      }
    }
    return best ? best.at : null;
  };
  const zone = (cls, halo, x, y, text) => {
    const [px, py] = spot(cls, X(x), Y(y));
    return `<text class="h-${cls}" x="${r1(px)}" y="${r1(py + 4.5)}" text-anchor="middle" font-size="13" font-weight="700" stroke="${halo}" stroke-width="3" stroke-linejoin="round" paint-order="stroke">${text}</text>`;
  };
  const axis = (attrs, text, size = 11) => `<text class="t-axis" ${attrs} font-size="${size}" fill="#526071">${text}</text>`;
  const sub = (a, b) => `${a}<tspan font-size="11" dy="3">${b}</tspan><tspan dy="-3"> </tspan>`;
  const at7 = 20 + 7 / 0.73; // Schnitt der A-Linie mit I_P = 7
  let s = area('ml', '#efe6cc', [[0, 0], [4, 4], [A_LINE_FLAT, 4], [50, A(50)], [50, 0]])
    + area('mh', '#dccfa8', [[50, 0], [50, A(50)], [100, A(100)], [100, 0]])
    + area('clml', '#ffffff', [[4, 4], [7, 7], [at7, 7], [A_LINE_FLAT, 4]])
    + area('cl', '#e3ebf7', [[7, 7], [30, 30], [30, A(30)], [at7, 7]])
    + area('cm', '#c9d8f0', [[30, 30], [50, 50], [50, A(50)], [30, A(30)]])
    + area('ch', '#adc3e8', [[50, 50], [60, 60], [100, 60], [100, A(100)], [50, A(50)]]);
  for (let v = 0; v <= 100; v += 10) s += line(v, 0, v, Math.min(v, IP_MAX), 0.6, 'w') + axis(`x="${X(v)}" y="${Y(0) + 15}" text-anchor="middle"`, v);
  for (let v = 0; v <= IP_MAX; v += 10) s += line(v, v, 100, v, 0.6, 'w') + axis(`x="${left - 6}" y="${r1(Y(v) + 4)}" text-anchor="end"`, v);
  s += line(0, 0, 60, 60, 1.4) + line(0, 0, 100, 0, 1.4)
    + line(4, 4, A_LINE_FLAT, 4, 1.8, 'k') + line(A_LINE_FLAT, 4, 100, A(100), 2.2, 'k')
    + line(7, 7, at7, 7, 1.2, 'k') + line(30, A(30), 30, 30, 1.2, 'k') + line(50, 0, 50, 50, 1.2, 'k');
  let dot = '';
  if (shown) {
    // über dem Bildrand (I_P > 60): Pfeil nach oben statt Punkt
    if (ip <= IP_MAX) {
      s += line(wl, 0, wl, ip, 1.2, 'o') + line(0, ip, wl, ip, 1.2, 'o');
      dot = `<circle class="dot" cx="${X(wl)}" cy="${Y(ip)}" r="6" fill="#d97706" stroke="#ffffff" stroke-width="2"/>`;
    } else {
      s += line(wl, 0, wl, IP_MAX, 1.2, 'o');
      dot = `<path class="dot" d="M${X(wl)} ${r1(Y(IP_MAX) - 10)}l7 11h-14z" fill="#d97706" stroke="#ffffff" stroke-width="1.5"/>`;
    }
  }
  // CL-ML steht neben seinem schmalen Feld: Läuft die waagrechte Hilfslinie dort durch, rückt es samt
  // seiner Hinweislinie darüber
  const outY = shown && ip <= IP_MAX && Math.abs(24 - ip) * sy < 12 ? ip + 13 / sy : 24;
  s += line(9, outY - 3.5, 13, 5.6, 1, 'k') + zone('cl', '#e3ebf7', 20, 11.5, 'CL') + zone('out', '#ffffff', 8, outY, 'CL-ML') + zone('cm', '#c9d8f0', 40, 25, 'CM')
    + zone('ch', '#adc3e8', 66, 45, 'CH') + zone('ml', '#efe6cc', 41, 6, 'ML') + zone('mh', '#dccfa8', 74, 16, 'MH')
    + `<text transform="translate(${X(84)},${r1(Y(A(84)) - 6)}) rotate(${r1(-Math.atan((0.73 * sy) / sx) * DEG)})" text-anchor="middle" font-size="12" font-weight="600">${escapeHtml(L('A-Linie', 'A-line'))}</text>`
    + axis(`x="${X(50)}" y="${h - 7}" text-anchor="middle"`, `${escapeHtml(L('Fliessgrenze', 'Liquid limit'))} ${sub('w', 'L')}in %`, 12)
    + axis(`transform="translate(12,${Y(30)}) rotate(-90)" text-anchor="middle"`, `${escapeHtml(L('Plastizitätszahl', 'Plasticity index'))} ${sub('I', 'P')}in %`, 12);
  s += dot;
  const label = L('Plastizitätsdiagramm: Plastizitätszahl über der Fliessgrenze, mit A-Linie und den Feldern CL-ML, CL, CM, CH, ML und MH',
    'Plasticity chart: plasticity index over liquid limit, with A-line and the fields CL-ML, CL, CM, CH, ML and MH');
  return `<svg class="gb-chart" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" aria-label="${escapeHtml(label)}" fill="#1f2933">${s}</svg>`;
}

const WL = 'w<sub>L</sub>';
const WP = 'w<sub>P</sub>';
// Warum es (noch) keine Klasse gibt; '' = alles gut. wl, wp: Zahl oder null
export function labProblem(wl, wp, typedL, typedP) {
  if (!typedL || !typedP) return L('Trag beide Werte ein oder tippe im Diagramm auf die Stelle.', 'Enter both values or tap the spot in the chart.');
  if (!(wl > 0) || !(wp > 0)) return L('Beide Werte müssen Zahlen über 0 sein.', 'Both values must be numbers above 0.');
  // 0.6 statt 60: Als Anteil gelesen ergab das still „ML“ mit φ ≈ 30° statt CH mit 20° (Prüfrunde 24.12.2026)
  if (wl <= 1 || wp <= 1) return L('Werte in Prozent eintragen: 60 statt 0.6.', 'Enter the values in per cent: 60 instead of 0.6.');
  if (wl > 100) return L(`Das Diagramm reicht bis ${WL} = 100\u00a0%.`, `The chart ends at ${WL} = 100\u00a0%.`);
  if (wl <= wp) return L(`${WL} muss grösser sein als ${WP}.`, `${WL} must be greater than ${WP}.`);
  return '';
}

// Zahl aus dem Feld; die Einheit darf dabeistehen („40 %“)
const labNumber = (text) => readNumber(text, '%').value;

// Rechenweg und Ergebnis unter dem Diagramm
export function plasticityText(wl, wp) {
  const c = classifyPlasticity(wl, wp);
  const soil = soilClass(c.key);
  // Nahe an einer Grenze mehr Stellen, damit „8 %“ nicht unter „8 %“ liegt und „7 %“ nicht kleiner als „7 %“ ist
  // und so viele wie die Laborwerte, damit die Differenz aufgeht (49.99 − 20 = 29.99, nicht 30)
  const own = Math.max(...[wl, wp].map((v) => [0, 1, 2].find((d) => Math.abs(v * 10 ** d - Math.round(v * 10 ** d)) < 1e-6) ?? 2));
  const digits = [1, 2, 3, 4].find((d) => d >= own && num(c.ip, d) !== num(c.limit, d) && (c.ip === 7 || num(c.ip, d) !== '7')) || Math.max(1, own);
  const wlText = num(wl, [2, 3, 4].find((d) => [30, 50].every((limit) => wl === limit || num(wl, d) !== String(limit))) || 2);
  const line = wl > A_LINE_FLAT ? `0.73 · (${wlText} − 20) = ${num(c.a, digits)} %` : `4 % (${L('bis', 'up to')} ${WL} = ${A_LINE_FLAT} %)`;
  const mixed = c.key === 'CL-ML';
  const on = Math.abs(c.ip - c.limit) < 1e-9;
  const up = on ? L('Punkt auf der Linie', 'point on the line') : L('Punkt darüber', 'point above');
  const side = mixed ? up : c.above ? `${up}: ${L('<b>Ton</b>', '<b>clay</b>')}` : L('Punkt darunter: <b>Silt</b>', 'point below: <b>silt</b>');
  // Die Grenze, die danach entscheidet
  const rule = mixed ? L(`I<sub>P</sub> ≤ 7 % und ${WL} &lt; 30 %: Übergang von Ton zu Silt`, `I<sub>P</sub> ≤ 7 % and ${WL} &lt; 30 %: transition from clay to silt`)
    : c.key === 'CL' ? L(`${WL} &lt; 30 %: leicht plastisch`, `${WL} &lt; 30 %: low plasticity`)
      : c.key === 'CM' ? L(`${WL} von 30 bis 50 %: mittelplastisch`, `${WL} from 30 to 50 %: medium plasticity`)
        : c.key === 'ML' ? L(`${WL} bis 50 %: nicht hochplastisch`, `${WL} up to 50 %: not of high plasticity`)
          : L(`${WL} über 50 %: hochplastisch`, `${WL} above 50 %: high plasticity`);
  // Organische Böden (OL, OH) liegen im Diagramm in denselben Feldern, stehen aber nicht in der Tabelle der App: φ und γ
  // der anorganischen Klasse wären dort meist zu günstig. Das Kürzel richtet sich wie bei Silt und Ton nach w_L = 50 %
  const other = wl > 50 ? 'OH' : 'OL';
  const organic = L(`Fast schwarzer Boden? Dann ist er wohl organisch (${other}). φ ist dort meist kleiner: Diese Werte dann nicht übernehmen.`,
    `Almost black soil? Then it is probably organic (${other}). Its φ is usually smaller: do not use these values.`);
  const html = `<p>I<sub>P</sub> = ${WL} − ${WP} = ${wlText} − ${num(wp, 2)} = <b>${num(c.ip, digits)} %</b>${c.ip > IP_MAX ? ` (${L('über dem Bildrand', 'above the chart')})` : ''}</p>`
    + `<p>${L('A-Linie', 'A-line')}: ${line} → ${side}</p><p>${rule}</p>`
    + `<p class="gb-soil-res"><span>${c.key} · ${escapeHtml(soilName(c.key))}</span><span>φ ≈ ${soil.phi}°\u00a0±\u00a0${PHI_TOLERANCE}° · γ\u00a0≈\u00a0${soil.gamma}\u00a0kN/m³</span></p>`
    + `<p class="help">${organic}</p>`;
  return html.replace(/ %/g, '\u00a0%');
}

let dialog = null;
let take = null; // onTake des laufenden Fensters
const el = (id) => dialog.querySelector(`#${id}`);
const typed = () => ['soilWl', 'soilWp'].map((id) => el(id).value.trim());

function draw() {
  const texts = typed();
  const [wl, wp] = texts.map(labNumber);
  const problem = labProblem(wl, wp, texts[0], texts[1]);
  const mark = (id, bad) => {
    el(id).classList.toggle('invalid', bad);
    if (bad) el(id).setAttribute('aria-invalid', 'true');
    else el(id).removeAttribute('aria-invalid');
  };
  mark('soilWl', !!texts[0] && (!(wl > 1) || wl > 100));
  mark('soilWp', !!texts[1] && (!(wp > 1) || (wl > 0 && wl <= wp)));
  const box = el('soilChart');
  box.innerHTML = plasticityChart(wl, wp, { width: box.clientWidth || 440 });
  el('soilOut').innerHTML = problem ? `<p class="help">${problem}</p>` : plasticityText(wl, wp);
  const key = problem ? '' : classifyPlasticity(wl, wp).key;
  dialog.dataset.soil = key;
  el('soilTake').textContent = key ? L(`${key} übernehmen`, `Use ${key}`) : L('Übernehmen', 'Use');
  el('soilTake').disabled = !key;
  // Passt das Fenster nicht ganz auf den Bildschirm (Handy, grosse Schrift), bleibt „übernehmen“ unten stehen. Erst
  // messen, wenn der Knopf seinen Text hat: „CL-ML übernehmen“ kann umbrechen
  dialog.classList.remove('is-tall');
  dialog.classList.toggle('is-tall', dialog.scrollHeight > dialog.clientHeight + 1);
}

// Klick ins Diagramm: beide Felder ausfüllen. „CL-ML“ steht neben seinem Feld, das am Handy keine 10 px hoch ist: Ein
// Klick auf das Kürzel gilt für die Mitte des Felds. Danach übernimmt Enter; am Handy bleibt die Tastatur zu.
function pick(event, svg) {
  const box = svg.getBoundingClientRect();
  const { width } = svg.viewBox.baseVal;
  const scale = width / box.width;
  const at = event.target.closest('.h-out') ? [20, 14] : plasticityPoint((event.clientX - box.left) * scale, (event.clientY - box.top) * scale, width);
  if (!at) return;
  ['soilWl', 'soilWp'].forEach((id, i) => { el(id).value = String(at[i]); });
  draw();
  el('soilTake').focus({ preventScroll: true });
}

function finish() {
  const key = dialog.dataset.soil;
  if (!key) return;
  const values = typed();
  dialog.close();
  if (take) take(key, values);
}

function build() {
  dialog = document.createElement('dialog');
  dialog.className = 'photo-dialog gb-soil-dialog';
  dialog.setAttribute('aria-labelledby', 'soilTitle');
  document.body.append(dialog);
  dialog.addEventListener('input', draw);
  // Klick neben das Fenster schliesst es – nicht der Klick in seinen Innenrand und nicht das Loslassen draussen, wenn
  // man im Feld Text markiert
  const outside = (event) => {
    const box = dialog.getBoundingClientRect();
    return event.target === dialog && (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom);
  };
  let pressedOutside = false;
  dialog.addEventListener('pointerdown', (event) => { pressedOutside = outside(event); });
  dialog.addEventListener('click', (event) => {
    if ((pressedOutside && outside(event)) || event.target.id === 'soilCancel') dialog.close();
    else if (event.target.id === 'soilTake') finish();
    else if (event.target.closest('#soilChart svg')) pick(event, event.target.closest('#soilChart svg'));
  });
  dialog.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' || !event.target.matches('input')) return;
    event.preventDefault();
    if (event.target.id === 'soilWl' && !el('soilWp').value.trim()) el('soilWp').focus();
    else finish();
  });
  window.addEventListener('resize', () => { if (dialog.open) draw(); });
}

// values: [w_L, w_P] als Text wie zuletzt eingegeben; onTake(Klasse, values)
export function openSoilDialog({ values = ['', ''], onTake = null } = {}) {
  if (!dialog) build();
  take = onTake;
  const field = (id, name, value) => `<label><span>${name}</span><span class="gb-soil-field"><input type="text" inputmode="decimal" autocomplete="off" spellcheck="false" id="${id}" aria-describedby="soilOut" value="${escapeHtml(value)}"> %</span></label>`;
  dialog.innerHTML = `<h2 id="soilTitle">${escapeHtml(L('Boden bestimmen', 'Find the soil class'))}</h2>`
    + `<p class="help">${escapeHtml(L('Für Silt und Ton: Trag zwei Laborwerte ein oder tippe auf eine Stelle im Plastizitätsdiagramm, dann siehst du die Klasse. Bei Kies und Sand zählt zuerst die Körnung: Wähle ihre Klasse direkt in der Liste.', 'For silt and clay, enter two laboratory values or tap a spot in the plasticity chart to see the class. For gravel and sand the grading comes first: choose their class directly from the list.'))}</p>`
    + `<div class="gb-soil-in">${field('soilWl', `${escapeHtml(L('Fliessgrenze', 'Liquid limit'))} ${WL}`, values[0])}${field('soilWp', `${escapeHtml(L('Ausrollgrenze', 'Plastic limit'))} ${WP}`, values[1])}</div>`
    + `<div id="soilChart"></div><div id="soilOut" aria-live="polite"></div>`
    + `<p class="help gb-soil-src">${escapeHtml(L(`Klasse nach SN 670 004-2b-NA. φ und γ: ${soilSource()}.`, `Class to SN 670 004-2b-NA. φ and γ: ${soilSource()}.`))}</p>`
    + `<div class="photo-actions"><button type="button" id="soilCancel">${escapeHtml(L('Abbrechen', 'Cancel'))}</button><button type="button" class="primary" id="soilTake" disabled></button></div>`;
  dialog.showModal();
  draw();
  el('soilWl').focus();
  el('soilWl').select();
}
