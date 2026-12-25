// Böllersalut im bayrischen Aussehen (look.js): Zu Beginn einer Partie heben alle Bauern den Handböller und schiessen einmal in
// die Luft, erst Weiss von links nach rechts, gleich danach Schwarz. Alles hier ist rein (ohne DOM) und in tests-salute.js
// geprüft: wer wann schiesst, welches Bild der Bauer zeigt, wo Feuer und Rauch stehen. Gezeichnet wird in board-pixel.js
// (salute), geknallt in sound.js (shot): für jeden Bauern, der schiesst, genau ein Knall, genau zu seinem Feuer.
import { ANIM } from './units.js';

// Blatt der Effekte (pixel/salute.png, erzeugt von tools/make-pixel-units.mjs --bayern): eine Zeile, Bilder zu 96 × 160, der
// Standpunkt der Figur bei (42, 146). Spalten: Glanz am Lauf (star), Feuer (fire), Feuerschein auf dem Schützen (glow), dünne
// Rauchfahne aus der Mündung (wisp), dann drei Rauchwolken zu je acht Bildern (smoke)
export const FX = { width: 96, height: 160, anchorX: 42, anchorY: 146, frames: 34, star: [0, 1, 2], fire: [3, 4, 5], glow: 6, wisp: [7, 8, 9], smoke: 10, clouds: 3, puffs: 8 };

// Zeiten in ms ab dem Start
export const SALUTE = {
  raise: 60,                // bis hier stehen alle in Ruhe, dann heben die Bauern den Böller
  first: 420,               // erster Schuss
  beat: 70,                 // von Bauer zu Bauer: eine schnelle Reihe, jeder Knall einzeln zu hören (Wahl des Nutzers, 25.12.2026)
  answer: 130,              // vom letzten Schuss der einen bis zum ersten der anderen Seite
  spark: 35,                // so kurz vor dem Knall zündet es: der Arm geht hoch, eine kleine Flamme. Die grosse kommt genau mit dem Knall
  hold: 260,                // so lange nach dem Knall steht das Schussbild
  kick: 70,                 // Rückstoss: so lange sackt der Schütze zwei Bildpunkte tiefer
  starLead: 170, starPart: 45, wispPart: 130,
  flame: 70, embers: 80,    // grosse Flamme, dann verglüht sie. Die Flamme ist aus, wenn der nächste Bauer schiesst: So sieht man, wer knallt
  lowerW: 680, lowerB: 400, lowering: 220,      // nach dem letzten Schuss seiner Seite setzt der Bauer ab
  after: 1400,              // nach dem allerletzten Schuss ist der letzte Rauch weg
  ready: 250,               // so früh erfährt der Ton vom nächsten Schuss, damit er den Verzug der Lautsprecher ausgleichen kann
  screen: 30,               // so lange braucht ein gezeichnetes Bild bis auf den Schirm (ein bis zwei Bilder): um so viel später der Knall
};
// ein Bauer, der schlägt (units.js planScene, extra.shot), schiesst nicht in die Luft, sondern auf den Gegner (Wunsch des Nutzers):
// anlegen (draw), zielen, zünden, mit dem Knall trifft er. Er bleibt stehen, bis das Feuer aus ist, sonst hinge es allein in der
// Luft; erst dann senkt er den Böller und tritt aufs Feld. raise: bis zum Knall; reach: so weit weg bleibt er stehen (Felder)
export const SOLO = { raise: 230, draw: 50, spark: SALUTE.spark, stay: SALUTE.flame + SALUTE.embers + 10, lower: 50, kick: SALUTE.kick, ready: SALUTE.ready, reach: 1 };
// Blatt dazu (pixel/aim.png): je Zeile eine Richtung auf dem Schirm (schräg hinauf, zur Seite, schräg hinunter), Bilder zu
// 128 × 144, der Standpunkt der Figur bei (42, 100). Spalten: der zielende Bauer (Weiss, Schwarz), Feuer, Feuerschein auf ihm,
// Pulverdampf. back: Rückstoss in Bildpunkten, gegen die Richtung des Schusses; at: wo der Gegner dabei steht, in Feldern
export const AIM = {
  width: 128, height: 144, anchorX: 42, anchorY: 100, columns: 12, rows: 3, shooter: { w: 0, b: 1 }, fire: [2, 3, 4], glow: 5, smoke: 6, puffs: [50, 70, 110, 150, 200, 260], smokeAt: 40, after: 900,
  back: [[-2, 2], [-3, 0], [-2, -2]], at: [[0.7, -0.7], [1, 0], [0.7, 0.7]],
};
// Zeile des Blatts für einen Gegner, der dy Felder tiefer (oder höher) auf dem Schirm steht
export const aimRow = (dy) => (dy < -0.3 ? 0 : dy > 0.3 ? 2 : 1);
// was t ms nach dem Knall um ihn herum zu sehen ist: Spalten aus AIM, −1 = nichts
export function aimAt(t) {
  const [spark, flame, embers] = AIM.fire;
  let puff = 0, since = t - AIM.smokeAt;
  while (puff < AIM.puffs.length && since >= AIM.puffs[puff]) since -= AIM.puffs[puff++];
  return {
    front: t < -SALUTE.spark ? -1 : t < 0 ? spark : t < SALUTE.flame ? flame : t < SALUTE.flame + SALUTE.embers ? embers : -1,
    glow: t >= 0 && t < SALUTE.flame ? AIM.glow : -1,
    smoke: since >= 0 && puff < AIM.puffs.length ? AIM.smoke + puff : -1,
  };
}
// Rauch: Beginn nach dem Schuss, Dauer je Bild (schiesst schnell heraus, steigt langsam, zieht dünn ab), Abdrift in Bildpunkten.
// Damit nicht alle gleich qualmen, haben die acht Schützen eigene Wolken, Dauern und Höhen
const SMOKE_AT = 50, SMOKE_PARTS = [60, 70, 90, 120, 150, 190, 230, 260], WIND = [0, 0, -1, -3, -5, -8, -11, -14];
const CLOUD = [0, 1, 2, 1, 0, 2, 1, 0], LINGER = [1, 1.1, 0.94, 1.04, 1.12, 0.96, 1.08, 1], RISE = [0, -4, 2, -2, -5, 1, -3, 3];

// Zeitplan. pawns: [{ square, color, col, row }], col und row auf dem Schirm von links und oben (0–7). Jede Seite schiesst von
// links nach rechts, ohne Lücke für fehlende Bauern. shots: dazu n (der wievielte seiner Seite), at (Schuss) und lower (Absetzen)
export function salutePlan(pawns) {
  const shots = [];
  let at = SALUTE.first, end = 0;
  for (const color of ['w', 'b']) {
    const row = pawns.filter((pawn) => pawn.color === color).sort((a, b) => a.col - b.col || a.row - b.row);
    if (!row.length) continue;
    const last = at + (row.length - 1) * SALUTE.beat, lower = last + (color === 'w' ? SALUTE.lowerW : SALUTE.lowerB);
    row.forEach((pawn, n) => shots.push({ ...pawn, n, at: at + n * SALUTE.beat, lower }));
    end = last + SALUTE.after;
    at = last + SALUTE.answer;
  }
  return { shots, end };
}

// der Bauer zur Zeit t: Bild aus dem Blatt der Figuren (heben, Schuss, absetzen: seine Schlagbilder) und Rückstoss in Bildpunkten
export function shooterAt(shot, t) {
  const [raised, fired, lowered] = ANIM.strike, kick = t >= shot.at && t < shot.at + SALUTE.kick ? 2 : 0;
  if (t < SALUTE.raise || t >= shot.lower + SALUTE.lowering) return { frame: ANIM.idle[0], kick };
  if (t >= shot.lower) return { frame: lowered, kick };
  return { frame: t >= shot.at - SALUTE.spark && t < shot.at + SALUTE.hold ? fired : raised, kick };
}

// was zur Zeit t um ihn herum zu sehen ist: Spalten aus FX, −1 = nichts. front: Glanz, Feuer oder Rauchfahne; x, y: Bildpunkte
export function smokeAt(shot, t) {
  const who = shot.color === 'b' ? 7 - shot.col : shot.col;
  let since = (t - shot.at - SMOKE_AT) / LINGER[who];
  for (let puff = 0; puff < SMOKE_PARTS.length && since >= 0; since -= SMOKE_PARTS[puff++]) {
    if (since < SMOKE_PARTS[puff]) return { frame: FX.smoke + CLOUD[who] * FX.puffs + puff, x: WIND[puff], y: puff > 2 ? RISE[who] : 0 };
  }
  return { frame: -1, x: 0, y: 0 };
}
export function flashAt(shot, t) {
  const since = t - shot.at, star = Math.floor((since + SALUTE.starLead) / SALUTE.starPart), [spark, flame, embers] = FX.fire;
  if (since >= -SALUTE.spark && since < 0) return { front: spark, glow: -1 };
  if (star >= 0 && star < FX.star.length) return { front: FX.star[star], glow: -1 };
  if (since >= 0 && since < SALUTE.flame) return { front: flame, glow: FX.glow };
  if (since >= 0 && since < SALUTE.flame + SALUTE.embers) return { front: embers, glow: -1 };
  if (since >= SALUTE.hold && t < shot.lower) return { front: FX.wisp[Math.floor(since / SALUTE.wispPart) % FX.wisp.length], glow: -1 };
  return { front: -1, glow: -1 };
}
