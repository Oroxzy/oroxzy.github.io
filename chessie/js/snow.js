// Schnee (html[data-snow="on"], index.html: Weihnachten und Bayrisch im Schnee): ein paar kleine Pixel-Schneeflocken rieseln über das Brett – nur über
// die 8 × 8 Felder, über Figuren und Pfeilen, aber unter dem Umwandlungsfenster und den Einblendungen (chessie.css
// .snow). Geladen wird die Datei nur dann (app.js); sonst gibt es weder Canvas noch Last. Ist die Bewegung
// aus (Schalter „Bewegung“ der App, wie bei den Figuren; die Systemeinstellung „Animationen aus“ zählt hier wie sonst
// in Chessie nicht) oder der Tab versteckt, steht alles still. Auch solange die Figuren auf Knopfdruck tanzen (board.js
// dance), bleiben die Flocken stehen, wo sie sind: Zöge eine über eine tanzende Figur, wechselte dort die Helligkeit öfter
// als dreimal je Sekunde.

// Farben aus dem Schnee auf dem Brett (tools/make-pixel-art.mjs): weiss mit Blautönen, die Schattenseite eisblau
const ICE = '#7fb2ef', PALE = '#b5daff', FROST = '#e2f2ff', WHITE = '#ffffff';
// Gerechnet wird in Bildpunkten der Brett-Grafik (pixel/board.png: 400 × 400, ein Feld = 50); ein Bildpunkt einer Flocke
// ist so gross wie einer des Bretts. COUNT Flocken auf dem ganzen Brett.
export const BOARD = 400, CELL = 50, COUNT = 18;
// Arten von fern nach nah: Muster aus Bildpunkten [x, y, Farbe über dunklem Feld, Farbe über hellem Feld],
// Fallgeschwindigkeit je Sekunde, Wiegen und Deckkraft. Weiss ginge auf den hellen Feldern unter, Eisblau auf den
// dunklen; darum wechselt die Farbe mit dem Feld darunter. „share“ = Anteil an allen Flocken
export const KINDS = [
  { share: 0.45, speed: [6, 10], sway: [1.5, 3], alpha: 0.9, dots: [[0, 0, FROST, ICE]] },
  { share: 0.35, speed: [11, 16], sway: [2.5, 4.5], alpha: 1, dots: [[0, 0, WHITE, FROST], [1, 0, FROST, PALE], [0, 1, FROST, PALE], [1, 1, ICE, ICE]] },
  { share: 0.2, speed: [17, 22], sway: [3.5, 6], alpha: 1, dots: [[1, 0, PALE, ICE], [0, 1, PALE, ICE], [1, 1, WHITE, WHITE], [2, 1, PALE, ICE], [1, 2, PALE, ICE]] },
];
const EDGE = 3; // so weit über und unter dem Brett entstehen und verschwinden die Flocken

// Soll es schneien? Nur bei Schnee auf dem Brett, mit Bewegung und im sichtbaren Tab, und nicht, solange die Figuren tanzen
export function snowing({ snow, motion, hidden, dancing = false }) {
  return snow === 'on' && motion !== 'off' && !hidden && !dancing;
}

// Liegt der Bildpunkt über einem hellen Feld? Oben links ist es immer hell, auch bei gedrehtem Brett
export function onLight(x, y) {
  return (Math.floor(x / CELL) + Math.floor(y / CELL)) % 2 === 0;
}

const between = ([low, high], random) => low + (high - low) * random();

// eine neue Flocke: irgendwo auf dem Brett (Anfang) oder knapp über dem oberen Rand
export function makeFlake(random = Math.random, anywhere = true) {
  let pick = random(), kind = 0;
  while (kind < KINDS.length - 1 && pick >= KINDS[kind].share) pick -= KINDS[kind++].share;
  return {
    kind, x: random() * BOARD, y: anywhere ? random() * (BOARD + 2 * EDGE) - EDGE : -EDGE,
    speed: between(KINDS[kind].speed, random), sway: between(KINDS[kind].sway, random),
    pace: 0.35 + 0.5 * random(), phase: random() * 2 * Math.PI,
  };
}

// alle Flocken um „seconds“ weiter; was unten hinaus ist, kommt oben an neuer Stelle wieder
export function fall(flakes, seconds, random = Math.random) {
  for (let i = 0; i < flakes.length; i++) {
    const flake = flakes[i];
    flake.y += flake.speed * seconds;
    flake.phase += flake.pace * seconds;
    if (flake.y > BOARD + EDGE) flakes[i] = makeFlake(random, false);
  }
}

// Stelle auf ganzen Bildpunkten des Bretts (ruckt wie alles Bewegte der Pixel-Grafik)
export function place(flake) {
  return [Math.round(flake.x + flake.sway * Math.sin(flake.phase)), Math.round(flake.y)];
}

export function startSnow() {
  const root = document.documentElement, board = document.getElementById('boardPixel');
  if (root.dataset.snow !== 'on' || !board || document.querySelector('canvas.snow')) return;
  const canvas = document.createElement('canvas');
  canvas.className = 'snow';
  canvas.setAttribute('aria-hidden', 'true');
  canvas.hidden = true;
  board.after(canvas); // in .board-wrap: über dem Brett, vor (also unter) Umwandlung und Einblendungen
  const pen = canvas.getContext('2d');
  const flakes = Array.from({ length: COUNT }, () => makeFlake());
  let frame = 0, last = 0;

  // Der Canvas hat genau so viele Bildpunkte wie Geräte-Pixel (devicePixelRatio und Schrift-Zoom eingerechnet). Ein
  // Bildpunkt des Bretts ist selten eine ganze Zahl Geräte-Pixel; jede Flocke liegt trotzdem auf ganzen: so bleibt
  // sie scharf. Was über den Rand der Felder ragte, schneidet der Canvas ab.
  function draw() {
    pen.clearRect(0, 0, canvas.width, canvas.height);
    const scale = canvas.width / BOARD, dot = Math.max(1, Math.ceil(scale - 0.05));
    for (const flake of flakes) {
      const [x, y] = place(flake), kind = KINDS[flake.kind], left = Math.round(x * scale), top = Math.round(y * scale);
      pen.globalAlpha = kind.alpha;
      for (const [dx, dy, onDark, onPale] of kind.dots) {
        pen.fillStyle = onLight(x + dx, y + dy) ? onPale : onDark;
        pen.fillRect(left + dx * dot, top + dy * dot, dot, dot);
      }
    }
  }
  function tick(now) {
    frame = requestAnimationFrame(tick);
    const passed = now - last;
    if (passed < 30) return; // rund 30 Bilder je Sekunde genügen
    last = now;
    fall(flakes, Math.min(passed, 100) / 1000);
    draw();
  }
  function update() {
    // erlaubt: Schnee und Bewegung an; im versteckten Tab und während des Tanzes bleibt das Bild bloss stehen
    const state = { snow: root.dataset.snow, motion: root.dataset.motion };
    const on = snowing({ ...state, hidden: document.hidden, dancing: board.classList.contains('dancing') });
    canvas.hidden = !snowing({ ...state, hidden: false });
    if (on && !frame) { last = performance.now(); frame = requestAnimationFrame(tick); }
    else if (!on && frame) { cancelAnimationFrame(frame); frame = 0; }
  }
  new ResizeObserver(([entry]) => {
    const { inlineSize, blockSize } = entry.contentBoxSize[0], device = entry.devicePixelContentBoxSize?.[0];
    if (!inlineSize || !blockSize) return;
    const zoom = (window.devicePixelRatio || 1) * (parseFloat(root.style.zoom) || 1);
    const width = device?.inlineSize ?? Math.round(inlineSize * zoom), height = device?.blockSize ?? Math.round(blockSize * zoom);
    if (canvas.width !== width) canvas.width = width;
    if (canvas.height !== height) canvas.height = height;
    draw();
  }).observe(canvas);
  new MutationObserver(update).observe(root, { attributes: true, attributeFilter: ['data-motion', 'data-snow'] });
  new MutationObserver(update).observe(board, { attributes: true, attributeFilter: ['class'] });      // Tanz beginnt oder endet
  document.addEventListener('visibilitychange', update);
  update();
}

if (typeof document !== 'undefined') startSnow();
