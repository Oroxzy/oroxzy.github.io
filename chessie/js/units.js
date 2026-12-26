// Pixel-Figuren als Einheiten: Aufbau des Sprite-Blatts (web/pixel/units.png, erzeugt von tools/make-pixel-units.mjs),
// Wahl des Bilds und der Ablauf eines Zugs als kleine Szene. Alles hier ist rein (ohne DOM) und in tests-core.js geprüft;
// gezeichnet und abgespielt wird in board-pixel.js.

// Ein Bild ist 96 × 96 Bildpunkte, der Standpunkt der Figur (Mitte der Füsse) liegt bei (42, 82). Ein Feld misst wie im
// Brettbild 50 Punkte; es liegt im Bild bei x 17…67, y 42…92. In Ruhe ragt keine Figur mehr als 10 Punkte darüber;
// der Platz rundum ist für Waffen, Sprünge und liegende Figuren.
export const UNIT = { width: 96, height: 96, anchorX: 42, anchorY: 82, cell: 50, frames: 30 };
// Zeilen des Blatts: erst Weiss, dann Schwarz, je p n b r q k; darunter eine Zeile mit den Schatten und den Pfützen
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
  weep: [19, 20, 21, 22],   // Weinen der Verlierer: Kopf hängt, Schluchzer, eine Träne fällt, aufschauen und schniefen (WEEP)
  sob: [23, 24],            // nur der König: liegt matt am Boden und weint
  howl: [25, 26],           // kurz losheulen: feine Tröpfchen fliegen im Bogen
  breath: [27, 28, 29],     // Zwischenhaltungen der Ruhe: ein Viertel, die Hälfte, drei Viertel eingeatmet (breathFrame)
};
export const FLINCH = ANIM.die[0], DOWN = ANIM.die[3];
// Schatten: Spalte 0 klein (Bauer), 1 mittel, 2 gross (König, Springer), 3 liegend
export const shadowColumn = (type) => ({ p: 0, n: 2, k: 2 }[type] ?? 1);
// kleine Pfütze unter weinenden Figuren in zwei Grössen (Spalten der Schattenzeile)
export const PUDDLE = [19, 20];

// Ruhe: jede Figur atmet zeitversetzt. tick zählt die langsamen Bilder des Bretts (4 je Sekunde; das Brett zählt in
// Vierteln davon, siehe idleShare), seed ist je Feld verschieden. Von 12 Ticks ist die Figur 5 lang „eingeatmet“; die gewählte Figur atmet dreimal so schnell.
export function squareSeed(square) { return (square.charCodeAt(0) * 7 + square.charCodeAt(1) * 5) % 12; }
export function idleFrame(tick, seed, lively = false, type = '') {
  if (type === 'r') return ANIM.idle[0];                     // ein Turm atmet nicht
  const phase = (lively ? tick * 3 + seed : tick + seed) % 12;
  return ANIM.idle[phase < 5 ? 1 : 0];
}
// Weicher Wechsel der Ruhe: Die zwei Bilder unterscheiden sich um einen Bildpunkt (der Körper hebt sich), ein harter
// Wechsel ruckt. Darum schaut das Brett IDLE_PARTS-mal je Tick nach (16-mal je Sekunde) und geht nach jedem Wechsel von
// idleFrame über IDLE_FADE − 1 Zwischenhaltungen ins neue Bild. idleShare = wie weit eingeatmet, 0 … 1; tick darf
// Bruchteile haben. breathFrame = das Bild dazu: Jede Zwischenhaltung ist ein eigenes, scharfes Bild (bis 25.12.2026 lagen
// die zwei Bilder halb durchsichtig übereinander; der Nutzer sah den doppelten Rand).
// Die erste Zwischenstufe kommt genau dann, wenn idleFrame wechselt, drei Teile später (188 ms) steht das neue Bild ganz
// da. Die gewählte Figur wechselt frühestens nach 5/3 Ticks wieder (417 ms), der Übergang ist also immer fertig.
export const IDLE_PARTS = 4, IDLE_FADE = 4;
export function idleShare(tick, seed, lively = false, type = '') {
  if (type === 'r') return 0;                                // ein Turm atmet nicht
  const rate = lively ? 3 : 1, phase = (rate * tick + seed) % 12, breathIn = phase < 5;
  const since = (breathIn ? phase : phase - 5) / rate;       // Ticks seit dem Wechsel
  const part = Math.min(1, (Math.floor(since * IDLE_PARTS + 1e-9) + 1) / IDLE_FADE);
  return breathIn ? part : 1 - part;
}
export const breathFrame = (share) => [ANIM.idle[0], ...ANIM.breath, ANIM.idle[1]][Math.round(share * IDLE_FADE)];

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
// Holzfiguren haben keinen Stab: Läufer und Dame zaubern nicht, sie stossen den Gegner um wie die andern
const push = { strike: 'melee', hit: 'capture' };
export const WOODEN = { ...STYLE, b: { ...STYLE.b, ...push }, q: { ...STYLE.q, ...push } };
const SPEED = { slow: 1, fast: 0.66, drop: 0.66 };
export const LIMIT = { slow: { move: 900, capture: 1400 }, fast: { move: 600, capture: 930 }, drop: { move: 0, capture: 600 } };

// Szene zu einem Zug. plan: Ergebnis von planMotion (board.js); kind: 'slow' (Gegner), 'fast' (eigener Klick, Zurück/Vor),
// 'drop' (gezogen: die Figur steht schon, sie schlägt nur noch zu). xy(feld) → Ort [x, y] in Feldern auf dem Schirm.
// extra: { flipped, mate: Feld des mattgesetzten Königs, shot: Zeiten des Böllerschusses, mit dem ein Bauer schlägt (salute.js SOLO), aim: welches Bild er dabei zeigt (salute.js AIM, aimRow), wood: Holzfiguren (WOODEN) }.
// Ergebnis: { delay, actors, victims, cues: [{ at, name, … }], hitAt, landAt, mate, total }
//   actor:  { from, to, piece, was, style, face, segments: [{ t0, t1, anim, loops, a, b, hop, ease, face }], swapAt, end }
//   victim: { square, piece, at: Zeit des Treffers, face, push: [x, y], until, strike }
//   cues:   'walk' | 'gallop' | 'grind' beim Losgehen, 'hit' beim Treffer (sound: 'capture' | 'zap'), 'promote' bei der
//           Verwandlung, 'land' wenn die Figur steht; beim Böllerschuss dazu 'aim' (der Ton erfährt früh genug vom Knall)
//           und 'spark' (es zündet)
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
    const style = (extra.wood ? WOODEN : STYLE)[move.was.type], a = xy(move.from), b = xy(move.to);
    const dx = b[0] - a[0], distance = Math.hypot(dx, b[1] - a[1]);
    const actor = { from: move.from, to: move.to, piece: move.piece, was: move.was, style, face: facing(dx, home(move.was.color)), segments: [], swapAt: null, end: 0 };
    const victim = index === 0 ? plan.captured[0] : null, shot = victim && move.was.type === 'p' ? extra.shot : null;
    let t = delay + (index ? ms(90) : 0);                       // Rochade: der Turm setzt sich etwas später in Gang
    const walk = (from, to, time, more = {}) => {
      const length = Math.hypot(to[0] - from[0], to[1] - from[1]);
      actor.segments.push({ t0: t, t1: t + time, anim: 'walk', loops: Math.max(1, Math.round(length * style.steps)), a: from, b: to, hop: 0, ease: 'walk', ...more });
      t += time;
    };
    const hold = (anim, time, at, more = {}) => { actor.segments.push({ t0: t, t1: t + time, anim, loops: 1, a: at, b: at, hop: 0, ease: 'hold', ...more }); t += time; };
    // der Bauer schlägt mit dem Böller: Er zielt auf den Gegner (towards: dessen Ort auf dem Schirm), der Treffer ist der Knall, und
    // er steht so, bis das Feuer aus ist
    const shoot = (at, towards, raise) => {
      const frame = ANIM.strike[2], aim = shot.row(towards[1] - at[1]);
      scene.hitAt = t + raise;
      if (raise > shot.draw * 2) hold('strike', shot.draw, at, { frame });
      hold('strike', scene.hitAt - t + shot.stay, at, { frame, aim, kick: [scene.hitAt, scene.hitAt + shot.kick] });
      hold('strike', shot.lower, at, { frame });
      scene.cues.push({ at: Math.max(0, scene.hitAt - shot.ready), name: 'aim', sound: style.hit }, { at: scene.hitAt - shot.spark, name: 'spark', from: actor });
    };
    if (kind === 'drop') {
      // gezogen: die Figur steht schon auf dem Zielfeld und schlägt von dort zu
      if (victim) {
        const v = xy(victim.square), up = b[1] - a[1];
        if (shot) shoot(b, [b[0], b[1] + up], 100); else { scene.hitAt = t + 80; hold('strike', 220, b, { from: 0.34 }); }
        scene.victims.push(fallen(victim, scene.hitAt, xy, a, b, 380, style.strike, home));
        // er steht schon auf dem Feld des Gegners: Der weicht vor ihm zurück, dorthin, wohin der Böller zeigt
        if (shot) { const [sx, sy] = shot.at[shot.row(up)]; scene.victims[0].shove = [b[0] + sx * actor.face - v[0], b[1] + sy - v[1]]; }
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
        const reach = shot ? shot.reach : style.strike === 'magic' ? 1.2 : style.strike === 'ram' ? 0.62 : 0.8;
        const gap = Math.hypot(v[0] - a[0], v[1] - a[1]);
        const part = victim.square !== move.to ? 0 : Math.max(0, (gap - reach) / gap);
        const stop = [a[0] + (v[0] - a[0]) * part, a[1] + (v[1] - a[1]) * part];
        const turn = facing(v[0] - stop[0], actor.face);
        actor.face = turn;
        if (part > 0.01) walk(a, stop, ms(Math.min(500, 200 + gap * part * 75)), { ease: style.strike === 'ram' ? 'ram' : 'walk' });
        const ram = style.strike === 'ram';
        if (shot) shoot(stop, v, ms(shot.raise)); else { scene.hitAt = t + ms(ram ? 60 : 170); hold('strike', ms(ram ? 200 : 300), stop, ram ? { from: 0.34 } : {}); }
        scene.victims.push(fallen(victim, scene.hitAt, xy, stop, v, ms(430), style.strike, home));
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

// Ort und Bild eines Darstellers zur Zeit t: { x, y, lift, frame, face, kick } (x, y in Feldern, lift = Höhe über dem Boden,
// aim = er zielt mit dem Böller in diese Richtung, sonst −1; kick = Rückstoss: ja oder nein);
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
  else if (segment.frame !== undefined) frame = segment.frame;
  else if (segment.land && p > 0.7) frame = ANIM[segment.land][0];              // Springer bäumt sich vor der Landung auf
  else if (segment.from) frame = animFrame(segment.anim, segment.from + p * (1 - segment.from));
  else frame = animFrame(segment.anim, p, segment.loops);
  const kick = Boolean(segment.kick) && t >= segment.kick[0] && t < segment.kick[1], aim = t >= segment.t0 && t < actor.end ? segment.aim ?? -1 : -1;
  return { x, y, lift, frame, face: segment.face ?? actor.face, aim, kick };
}

function ease(kind, p) {
  if (kind === 'hold') return 0;
  if (kind === 'jump') return p;                                                 // gleichmässig durch die Luft
  if (kind === 'push') return p < 0.5 ? 2 * p * p : 1 - 2 * (1 - p) * (1 - p);   // schwer anfahren, schwer bremsen
  if (kind === 'ram') return p * p;                                              // immer schneller in den Gegner
  return p < 0.15 ? (p * p) / 0.255 : p > 0.85 ? 1 - ((1 - p) * (1 - p)) / 0.255 : (p - 0.075) / 0.85;   // kurz anlaufen und auslaufen
}

// Bild eines geschlagenen Darstellers zur Zeit t: steht bis zum Treffer, fällt in vier Bildern und wird dabei
// weggestossen, liegt, blinkt und ist am Ende (until) weg. shove: so weit weicht er schon vorher zurück. { frame, x, y, visible, hit }
export function victimAt(victim, t) {
  const [sx, sy] = victim.shove ?? [0, 0], back = Math.max(0, Math.min(1, t / (victim.at * 0.6)));
  if (t < victim.at) return { frame: ANIM.idle[0], x: sx * back, y: sy * back, visible: true, hit: false };
  const p = Math.min(1, (t - victim.at) / (victim.until - victim.at));
  const fall = Math.min(1, p / 0.6), slide = 1 - (1 - fall) * (1 - fall);
  const blink = p < 0.7 || Math.floor((p - 0.7) / 0.075) % 2 === 1;
  return { frame: animFrame('die', fall), x: sx + victim.push[0] * slide, y: sy + victim.push[1] * slide, visible: blink && p < 1, hit: p < 0.14 };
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

// ---------- Weinen ----------
// Nach dem Matt (und nach einer Aufgabe) lassen die Figuren des Verlierers den Kopf hängen und weinen, jede Art in ihrem
// Takt: Sie schluchzen einmal (sob ms), schauen auf und schniefen (SNIFF ms), heulen kurz los (howl ms, Tröpfchen im Bogen)
// und schluchzen dann ruhig weiter, im Ganzen sobs-mal. Bilder: ANIM.weep und ANIM.howl. Der Besitzer fand die Bögen
// knuffig, aber in Dick und dauernd zu viel (23.12.2026)
export const WEEP = {
  p: { sob: 700, sobs: 4, howl: 760 },     // Speer und Schild hängen
  n: { sob: 900, sobs: 3, howl: 950 },     // Kopf und Ohren hängen
  b: { sob: 820, sobs: 4, howl: 760 },     // wischt sich mit dem Ärmel die Augen, die Mitra kippt
  r: { sob: 1000, sobs: 3, howl: 950 },    // Banner auf halbmast, unter den Fenstern rinnen Tränen
  q: { sob: 640, sobs: 5, howl: 760 },     // tupft sich mit dem Taschentuch die Augen
  k: { sob: 860, sobs: 3, howl: 950 },     // stützt sich aufs Schwert; matt am Boden weint er im Liegen
};
export const SNIFF = 260;
export const WEEP_BEAT = 190;       // beim Heulen wechselt das Bild so schnell (ms)
export const WEEP_REST = 2;         // ruhiger Teil: einmal weinen, dann so viele Dauern (samt Weinen) still mit hängendem Kopf
export const weepPeriod = (type) => WEEP[type].sob * WEEP[type].sobs + SNIFF + WEEP[type].howl;

// Wer wann zu weinen beginnt: der mattgesetzte König (mate, Feld oder null) sofort, die andern nach und nach; jede Figur
// hat eine etwas andere Dauer. pieces: [{ square, type }] der Verliererseite. Ergebnis: [{ square, type, delay, period, down }]
export function weepPlan(pieces, mate = null) {
  return pieces.map(({ square, type }) => {
    const seed = squareSeed(square), down = type === 'k' && square === mate;
    return { square, type, delay: down ? 0 : 120 + ((seed * 7) % 12) * 45, period: Math.round(weepPeriod(type) * (0.92 + ((seed * 5) % 12) / 60)), down };
  }).sort((a, b) => a.delay - b.delay);
}

// Bild einer weinenden Figur. f = Zeit seit Beginn ihres Weinens in Dauern (ab 1: stille Pause des ruhigen Teils, nur
// ab und zu ein Schluchzer), down = der König liegt
export function weepAt(type, f, down = false) {
  const { sob, howl } = WEEP[type], period = weepPeriod(type), t = f * period, [hang, heave, fall, sniff] = ANIM.weep;
  if (down) return f >= 1 ? DOWN : ANIM.sob[Math.floor(t / WEEP_BEAT) % 2];
  if (f >= 1) return (t - period) % (sob * 3) < sob / 4 ? heave : hang;
  const loud = t - sob - SNIFF;                              // Zeit seit Beginn des Heulens
  if (loud >= 0 && loud < howl) return ANIM.howl[Math.floor(loud / WEEP_BEAT) % 2];
  if (loud < 0 && t >= sob) return sniff;
  const beat = ((loud < 0 ? t : loud - howl) % sob) / sob;
  return beat < 0.45 ? hang : beat < 0.7 ? heave : fall;
}

// Pfütze unter einer weinenden Figur: Stufe −1 (noch keine) … 1, nach der Zeit t (ms), die sie schon weint
export function puddleAt(t) { return t < 3000 ? -1 : t < 7000 ? 0 : 1; }
