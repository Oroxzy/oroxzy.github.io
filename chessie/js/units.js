// Pixel-Figuren als Einheiten: Aufbau des Sprite-Blatts (web/pixel/units.png, erzeugt von tools/make-pixel-units.mjs),
// Wahl des Bilds und der Ablauf eines Zugs als kleine Szene. Alles hier ist rein (ohne DOM) und in tests-core.js geprüft;
// gezeichnet und abgespielt wird in board-pixel.js.

// Ein Bild ist 96 × 96 Bildpunkte, der Standpunkt der Figur (Mitte der Füsse) liegt bei (42, 82). Ein Feld misst wie im
// Brettbild 50 Punkte; es liegt im Bild bei x 17…67, y 42…92. In Ruhe ragt keine Figur mehr als 10 Punkte darüber;
// der Platz rundum ist für Waffen, Sprünge und liegende Figuren.
export const UNIT = { width: 96, height: 96, anchorX: 42, anchorY: 82, cell: 50, frames: 19 };
// Zeilen des Blatts: erst Weiss, dann Schwarz, je p n b r q k; darunter eine Zeile mit den Schatten
export const TYPES = ['p', 'n', 'b', 'r', 'q', 'k'];
// Weihnachten (--xmas, im Dezember): nur die Bauern tragen eine Mütze; die anderen Figuren bleiben, wie sie sind
export const HATS = ['p'];
// … ausser dem Springer: er hat im Winter ein eigenes Modell und ist ein Rentier (Geweih, braunes Fell, Glöckchen)
export const REINDEER = ['n'];
// Figuren, die im Winter anders aussehen und darum ein eigenes Einzelbild haben (pixel/xmas-….png)
export const XMAS_OWN = [...HATS, ...REINDEER];
export const unitRow = (color, type) => (color === 'b' ? 6 : 0) + TYPES.indexOf(type);
export const SHADOW_ROW = 12;
export const SHEET = { width: UNIT.width * UNIT.frames, height: UNIT.height * 13 };
// Bilder je Bewegung (Spalten des Blatts)
export const ANIM = {
  idle: [0, 1],             // Ruhe: ausatmen, einatmen
  walk: [2, 3, 4, 5],       // Gehen (Springer: Galopp, Turm: Schieben, Läufer und Dame: Gleiten)
  strike: [6, 7, 8],        // ausholen, Treffer, zurück
  die: [9, 10, 11, 12],     // zurückzucken, kippen, aufschlagen, liegen
  cheer: [13, 14],          // Jubel des Siegers gleich nach dem Mattzug
  jubel: [15, 16, 17, 18],  // grosser Jubel aller Figuren: Anlauf, hoch, Schwung hin, Schwung her (CHEER)
};
export const FLINCH = ANIM.die[0], DOWN = ANIM.die[3];
// Schatten: Spalte 0 klein (Bauer), 1 mittel, 2 gross (König, Springer), 3 liegend
export const shadowColumn = (type) => ({ p: 0, n: 2, k: 2 }[type] ?? 1);

// Ruhe: jede Figur atmet zeitversetzt. tick zählt die langsamen Bilder des Bretts (4 je Sekunde), seed ist je Feld
// verschieden. Von 12 Ticks ist die Figur 5 lang „eingeatmet“; die gewählte Figur atmet dreimal so schnell.
export function squareSeed(square) { return (square.charCodeAt(0) * 7 + square.charCodeAt(1) * 5) % 12; }
export function idleFrame(tick, seed, lively = false, type = '') {
  if (type === 'r') return ANIM.idle[0];                     // ein Turm atmet nicht
  const phase = (lively ? tick * 3 + seed : tick + seed) % 12;
  return ANIM.idle[phase < 5 ? 1 : 0];
}

// Bild einer laufenden Bewegung: name aus ANIM, progress 0…1; loops = wie oft die Folge in der Zeit durchläuft
export function animFrame(name, progress, loops = 1) {
  const frames = ANIM[name];
  const at = Math.max(0, Math.min(0.9999, progress)) * loops;
  return frames[Math.min(frames.length - 1, Math.floor((at % 1) * frames.length + 1e-9))];
}

// Blickrichtung: nach rechts (1) oder links (−1). dx = Weg auf dem Schirm; ohne Seitwärtsweg bleibt es bei home.
export function facing(dx, home) { return dx > 0.01 ? 1 : dx < -0.01 ? -1 : home; }
// Grundstellung: die Seite unten im Bild schaut nach rechts, die oben nach links – die Heere schauen sich schräg an
export function homeFacing(color, flipped) { return (color === 'w') !== Boolean(flipped) ? 1 : -1; }

// ---------- Ablauf eines Zugs ----------
// Art der Bewegung je Figur: Klang beim Start, Schritte je Feld, Sprunghöhe (in Feldern), Art und Klang des Schlags
export const STYLE = {
  p: { walk: 'walk', steps: 1.6, hop: 0, strike: 'melee', hit: 'capture' },
  k: { walk: 'walk', steps: 1.2, hop: 0, strike: 'melee', hit: 'capture' },
  n: { walk: 'gallop', steps: 1, hop: 0.62, strike: 'stomp', hit: 'capture' },
  r: { walk: 'grind', steps: 0.7, hop: 0, strike: 'ram', hit: 'capture' },
  b: { walk: 'walk', steps: 0.8, hop: 0, strike: 'magic', hit: 'zap' },
  q: { walk: 'walk', steps: 0.8, hop: 0, strike: 'magic', hit: 'zap' },
};
const SPEED = { slow: 1, fast: 0.66, drop: 0.66 };
export const LIMIT = { slow: { move: 900, capture: 1400 }, fast: { move: 600, capture: 930 }, drop: { move: 0, capture: 600 } };

// Szene zu einem Zug. plan: Ergebnis von planMotion (board.js); kind: 'slow' (Gegner), 'fast' (eigener Klick, Zurück/Vor),
// 'drop' (gezogen: die Figur steht schon, sie schlägt nur noch zu). xy(feld) → Ort [x, y] in Feldern auf dem Schirm.
// extra: { flipped, mate: Feld des mattgesetzten Königs }.
// Ergebnis: { delay, actors, victims, cues: [{ at, name, … }], hitAt, landAt, mate, total }
//   actor:  { from, to, piece, was, style, face, segments: [{ t0, t1, anim, loops, a, b, hop, ease, face }], swapAt, end }
//   victim: { square, piece, at: Zeit des Treffers, face, push: [x, y], until, strike }
//   cues:   'walk' | 'gallop' | 'grind' beim Losgehen, 'hit' beim Treffer (sound: 'capture' | 'zap'), 'promote' bei der
//           Verwandlung, 'land' wenn die Figur steht
// Zeiten in ms ab Beginn. landAt = die Figur steht auf ihrem Feld; total = alles ist vorbei. Ohne Schlagen dauert der
// Gegnerzug höchstens 900 ms, mit Schlagen höchstens 1400 ms (LIMIT); eigene Züge laufen um ein Drittel schneller.
// Der Jubel des Siegers und der Fall des Königs beim Matt kommen danach dazu; der grosse Jubel aller Figuren (cheerPlan,
// cheerAt) ist keine Szene, er läuft danach frei auf dem Brett.
export function planScene(plan, kind, xy, extra = {}) {
  const speed = SPEED[kind] ?? 1, ms = (value) => Math.round(value * speed);
  const delay = kind === 'slow' ? 200 : 0;
  const scene = { delay, actors: [], victims: [], cues: [], hitAt: null, landAt: 0, mate: null, total: 0 };
  const home = (color) => homeFacing(color, extra.flipped);
  // Rochade: der König geht voran
  [...plan.moves].sort((x, y) => (y.was.type === 'k') - (x.was.type === 'k')).forEach((move, index) => {
    const style = STYLE[move.was.type], a = xy(move.from), b = xy(move.to);
    const dx = b[0] - a[0], distance = Math.hypot(dx, b[1] - a[1]);
    const actor = { from: move.from, to: move.to, piece: move.piece, was: move.was, style, face: facing(dx, home(move.was.color)), segments: [], swapAt: null, end: 0 };
    const victim = index === 0 ? plan.captured[0] : null;
    let t = delay + (index ? ms(90) : 0);                       // Rochade: der Turm setzt sich etwas später in Gang
    const walk = (from, to, time, more = {}) => {
      const length = Math.hypot(to[0] - from[0], to[1] - from[1]);
      actor.segments.push({ t0: t, t1: t + time, anim: 'walk', loops: Math.max(1, Math.round(length * style.steps)), a: from, b: to, hop: 0, ease: 'walk', ...more });
      t += time;
    };
    const hold = (anim, time, at, more = {}) => { actor.segments.push({ t0: t, t1: t + time, anim, loops: 1, a: at, b: at, hop: 0, ease: 'hold', ...more }); t += time; };
    if (kind === 'drop') {
      // gezogen: die Figur steht schon auf dem Zielfeld und schlägt von dort zu
      if (victim) {
        scene.hitAt = t + 80;
        scene.victims.push(fallen(victim, scene.hitAt, xy, a, b, 380, style.strike, home));
        hold('strike', 220, b, { from: 0.34 });
      }
    } else if (!victim) {
      // gewöhnlicher Zug: Bauer marschiert, Springer springt im Bogen, Turm schiebt, Läufer und Dame gleiten
      if (!index) scene.cues.push({ at: t, name: style.walk });
      walk(a, b, ms(Math.min(700, 340 + distance * 60)), { hop: style.hop ? style.hop + distance * 0.06 : 0, ease: style.hop ? 'jump' : style.walk === 'grind' ? 'push' : 'walk' });
    } else {
      const v = xy(victim.square);
      scene.cues.push({ at: t, name: style.walk });
      if (style.strike === 'stomp') {
        // Springer: ein Satz, er bäumt sich auf und landet auf dem Gegner
        walk(a, b, ms(Math.min(640, 420 + distance * 60)), { hop: style.hop + distance * 0.06, ease: 'jump', land: 'strike' });
        scene.hitAt = t - ms(50);
        scene.victims.push(fallen(victim, scene.hitAt, xy, a, b, ms(420), style.strike, home));
        hold('strike', ms(160), b, { from: 0.67 });
      } else {
        // heran bis kurz vor den Gegner (Läufer und Dame bleiben weiter weg und zaubern), zuschlagen, aufs Feld treten.
        // en passant: der Gegner steht neben dem Startfeld, der Bauer sticht von dort zu.
        const reach = style.strike === 'magic' ? 1.2 : style.strike === 'ram' ? 0.62 : 0.8;
        const gap = Math.hypot(v[0] - a[0], v[1] - a[1]);
        const part = victim.square !== move.to ? 0 : Math.max(0, (gap - reach) / gap);
        const stop = [a[0] + (v[0] - a[0]) * part, a[1] + (v[1] - a[1]) * part];
        const turn = facing(v[0] - stop[0], actor.face);
        actor.face = turn;
        if (part > 0.01) walk(a, stop, ms(Math.min(500, 200 + gap * part * 75)), { ease: style.strike === 'ram' ? 'ram' : 'walk' });
        const ram = style.strike === 'ram';
        scene.hitAt = t + ms(ram ? 60 : 170);
        scene.victims.push(fallen(victim, scene.hitAt, xy, stop, v, ms(430), style.strike, home));
        hold('strike', ms(ram ? 200 : 300), stop, ram ? { from: 0.34 } : {});
        walk(stop, b, ms(Math.min(400, 240 + Math.hypot(b[0] - stop[0], b[1] - stop[1]) * 110)), { face: facing(b[0] - stop[0], turn) });
      }
    }
    if (victim) scene.cues.push({ at: scene.hitAt, name: 'hit', sound: style.hit, strike: style.strike, square: victim.square, from: actor });
    // Umwandlung: der Bauer kommt an und verwandelt sich im Licht
    if (move.piece.type !== move.was.type) { actor.swapAt = t; scene.cues.push({ at: t, name: 'promote', square: move.to }); }
    actor.end = t;
    scene.landAt = Math.max(scene.landAt, t);
    scene.actors.push(actor);
  });
  scene.cues.push({ at: scene.landAt, name: 'land' });
  scene.total = scene.landAt;
  for (const victim of scene.victims) scene.total = Math.max(scene.total, victim.until);
  // Matt: der Sieger jubelt, der König fällt
  if (extra.mate) {
    const at = scene.total + 100;
    scene.mate = { square: extra.mate, at, down: at + 520, cheer: [at + 60, at + 760] };
    scene.total = at + 760;
  }
  scene.cues.sort((x, y) => x.at - y.at);
  return scene;
}

function fallen(victim, at, xy, from, to, time, strike, home) {
  const [vx, vy] = xy(victim.square);
  const dx = to[0] - from[0], dy = to[1] - from[1], length = Math.hypot(dx, dy) || 1;
  const far = strike === 'ram' ? 0.45 : strike === 'magic' ? 0.06 : strike === 'stomp' ? 0.12 : 0.22;
  // das Opfer schaut dem Angreifer entgegen und wird von ihm weg gestossen
  return { square: victim.square, piece: victim.piece, at, face: facing(from[0] - vx, home(victim.piece.color)), push: [(dx / length) * far, (dy / length) * far], until: at + time, strike, from: [vx, vy] };
}

// Ort und Bild eines Darstellers zur Zeit t: { x, y, lift, frame, face } (x, y in Feldern, lift = Höhe über dem Boden);
// null, wenn er sich in dieser Szene nicht rührt (gezogen, ohne Schlag)
export function actorAt(actor, t) {
  const segments = actor.segments;
  if (!segments.length) return null;
  let segment = segments[0];
  for (const next of segments) if (t >= next.t0) segment = next;
  const span = segment.t1 - segment.t0;
  const p = t < segment.t0 ? 0 : span > 0 ? Math.min(1, (t - segment.t0) / span) : 1;
  const e = ease(segment.ease, p);
  const x = segment.a[0] + (segment.b[0] - segment.a[0]) * e, y = segment.a[1] + (segment.b[1] - segment.a[1]) * e;
  const lift = segment.hop ? segment.hop * 4 * p * (1 - p) : 0;
  let frame;
  if (t < segment.t0 || t >= actor.end) frame = ANIM.idle[0];
  else if (segment.land && p > 0.7) frame = ANIM[segment.land][0];              // Springer bäumt sich vor der Landung auf
  else if (segment.from) frame = animFrame(segment.anim, segment.from + p * (1 - segment.from));
  else frame = animFrame(segment.anim, p, segment.loops);
  return { x, y, lift, frame, face: segment.face ?? actor.face };
}

function ease(kind, p) {
  if (kind === 'hold') return 0;
  if (kind === 'jump') return p;                                                 // gleichmässig durch die Luft
  if (kind === 'push') return p < 0.5 ? 2 * p * p : 1 - 2 * (1 - p) * (1 - p);   // schwer anfahren, schwer bremsen
  if (kind === 'ram') return p * p;                                              // immer schneller in den Gegner
  return p < 0.15 ? (p * p) / 0.255 : p > 0.85 ? 1 - ((1 - p) * (1 - p)) / 0.255 : (p - 0.075) / 0.85;   // kurz anlaufen und auslaufen
}

// Bild eines geschlagenen Darstellers zur Zeit t: steht bis zum Treffer, fällt in vier Bildern und wird dabei
// weggestossen, liegt, blinkt und ist am Ende (until) weg. { frame, x, y, visible, hit }
export function victimAt(victim, t) {
  if (t < victim.at) return { frame: ANIM.idle[0], x: 0, y: 0, visible: true, hit: false };
  const p = Math.min(1, (t - victim.at) / (victim.until - victim.at));
  const fall = Math.min(1, p / 0.6), slide = 1 - (1 - fall) * (1 - fall);
  const blink = p < 0.7 || Math.floor((p - 0.7) / 0.075) % 2 === 1;
  return { frame: animFrame('die', fall), x: victim.push[0] * slide, y: victim.push[1] * slide, visible: blink && p < 1, hit: p < 0.14 };
}

// Matt: Bild des fallenden Königs und des jubelnden Siegers zur Zeit t. { king, cheer: Bild oder null, hop }
export function mateAt(mate, t) {
  const fall = Math.max(0, Math.min(1, (t - mate.at) / (mate.down - mate.at)));
  const king = t < mate.at ? null : animFrame('die', fall);
  const [c0, c1] = mate.cheer;
  if (t < c0 || t >= c1) return { king, cheer: null, hop: 0 };
  const beat = ((t - c0) / 175) % 2;                                             // zwei Hüpfer je 350 ms
  return { king, cheer: ANIM.cheer[beat < 1 ? 1 : 0], hop: beat < 1 ? 0.16 * 4 * beat * (1 - beat) : 0 };
}

// ---------- Grosser Jubel ----------
// Nach dem Matt jubeln alle Figuren des Siegers, jede Art auf ihre Weise. Ein Hüpfer dauert period ms;
// hop = [von, bis, Höhe in Feldern] (Anteile der Dauer), steps = [bis Anteil, Bild]: 0…3 aus ANIM.jubel, null = Ruhebild.
// float: schwebt statt zu springen (Dame); dust: setzt mit Staub auf; rest: Bilder zwischen zwei Hüpfern im ruhigen Teil
// (der Turm lässt nur sein Banner wehen, die andern stehen in Ruhe).
export const CHEER = {
  p: { period: 600, hop: [0.15, 0.65, 0.3], steps: [[0.15, 0], [0.65, 1], [0.83, 2], [1, 3]] },                                   // Speer hoch und hüpfen
  n: { period: 940, hop: [0.12, 0.6, 0.06], steps: [[0.12, 0], [0.28, 1], [0.44, 2], [0.6, 1], [0.8, 3], [1, null]], dust: true },   // steigt, schlägt mit den Hufen
  b: { period: 780, hop: [0.2, 0.6, 0.16], steps: [[0.2, 0], [0.6, 1], [0.8, 2], [1, 3]] },                                       // schwingt den Krummstab
  r: { period: 1040, hop: [0.16, 0.44, 0.13], steps: [[0.16, 0], [0.44, 1], [0.58, 0], [0.79, 2], [1, 3]], rest: [2, 3], dust: true },   // kurzer schwerer Hüpfer, Banner weht
  q: { period: 1100, hop: [0.14, 0.78, 0.2], steps: [[0.14, 0], [0.36, 1], [0.6, 2], [0.78, 1], [1, 3]], float: true },           // schwebt, der Stein strahlt
  k: { period: 860, hop: [0.18, 0.6, 0.13], steps: [[0.18, 0], [0.6, 1], [0.8, 2], [1, 3]] },                                     // Schwert zum Himmel
};
export const CHEER_FREE = 2000;     // so lange jubeln die Figuren frei, dann kommt das Schlussfenster und sie werden ruhiger
export const CHEER_LIMIT = 19000;   // danach beginnt kein Hüpfer mehr: nach höchstens 20 Sekunden stehen alle wieder in Ruhe
export const CHEER_REST = 2.6;      // ruhiger Teil: ein Hüpfer, dann so viele Dauern Pause (samt Hüpfer)

// Wer wann einsetzt: zuerst der Held (das Feld des Mattzugs), dann springt der Jubel als Welle nach Abstand über.
// pieces: [{ square, type }] der Siegerseite, xy(feld) → Ort in Feldern. Jede Figur hat eine etwas andere Dauer,
// damit sie nicht im Gleichschritt hüpfen. Ergebnis nach Einsatz geordnet: [{ square, type, delay, period }]
export function cheerPlan(pieces, hero, xy) {
  const from = pieces.some((piece) => piece.square === hero) ? xy(hero) : null;
  return pieces.map(({ square, type }) => {
    const [x, y] = xy(square), seed = squareSeed(square);
    const delay = !from ? 40 * seed : square === hero ? 0 : Math.round(240 + Math.hypot(x - from[0], y - from[1]) * 85);
    return { square, type, delay, period: Math.round(CHEER[type].period * (0.92 + ((seed * 5) % 12) / 60)) };
  }).sort((a, b) => a.delay - b.delay);
}

// Bild und Höhe einer jubelnden Figur. f = Zeit seit Beginn ihres Hüpfers in Dauern (ab 1: Pause des ruhigen Teils),
// quiet = ruhiger Teil (niedriger). { frame: Bild oder null (Ruhe), lift: Höhe in Feldern, air: in der Luft }
export function cheerAt(type, f, quiet = false) {
  const style = CHEER[type];
  if (f >= 1) return { frame: style.rest ? ANIM.jubel[style.rest[Math.floor((f - 1) / 0.42) % 2]] : null, lift: 0, air: false };
  const step = style.steps.find(([until]) => f < until)[1];
  const [from, to, height] = style.hop, a = (f - from) / (to - from), air = a > 0 && a < 1;
  const curve = !air ? 0 : style.float ? Math.sqrt(Math.sin(Math.PI * a)) : 4 * a * (1 - a);
  return { frame: step === null ? null : ANIM.jubel[step], lift: curve * height * (quiet ? 0.6 : 1), air };
}
