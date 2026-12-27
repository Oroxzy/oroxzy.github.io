// Pixel-Brett: dasselbe flache Brett wie Board (board.js), gezeichnet im Stil der Strategiespiele der 90er –
// Steinplatten als ein Bild, die Figuren als kleine Einheiten mit Bewegungsbildern (Ruhe, Gehen, Schlag, Fallen, Jubel,
// Weinen).
// Die Bilder erzeugen tools/make-pixel-art.mjs (Brett) und tools/make-pixel-units.mjs (Figuren) nach web/pixel/; mit
// --xmas dieselben mit Weihnachtsmützen und Schnee, mit --bayern die Figuren in Tracht, mit --holz klassische Holzfiguren, mit --staunton Turnierfiguren, mit --turnier dieselben schwarz-weiss und dazu ein grünes Brett. Welche gelten, sagt look.js.
// Die Figuren stehen auf ihrem Feld und ragen in Ruhe oben höchstens 20 von 100 Einheiten ins Feld dahinter; Treffer und
// Züge rechnet Board unverändert über die quadratischen Felder. Wie ein Zug abläuft, steht rein in units.js (planScene);
// hier wird er nur abgespielt.
import { Board, el, calm, starsCalm, starPhase, play } from './board.js';
import { XMAS, SNOW, BAYERN, WOOD } from './look.js';
import { FX, SALUTE, SOLO, AIM, aimRow, aimAt, salutePlan, shooterAt, smokeAt, flashAt } from './salute.js';
import { UNIT, SHEET, XMAS_OWN, SHADOW_ROW, PUDDLE, DOWN, FLINCH, ANIM, CHEER, unitRow, shadowColumn, squareSeed, idleFrame, idleShare, breathFrame, IDLE_PARTS, homeFacing, planScene, actorAt, victimAt, mateAt } from './units.js';

export const pixelPiece = (color, type) => `pixel/${WOOD ? `${WOOD}-` : BAYERN ? 'bayern-' : XMAS && XMAS_OWN.includes(type) ? 'xmas-' : ''}${color}${type.toUpperCase()}.png`;
// die Zahl der Spalten in der Adresse: Ein Blatt aus dem Zwischenspeicher, das noch weniger hat, passt nicht zu diesem Code
// gedrechselte Figuren stehen in Ruhe ganz still, alle wie der Turm
const restType = (type) => (WOOD ? 'r' : type);
const UNITS = `pixel/${WOOD ? `units-${WOOD}` : BAYERN ? 'units-bayern' : XMAS ? 'units-xmas' : 'units'}.png?v=${UNIT.frames}`;
// Böller, nur im bayrischen Aussehen: Glanz, Feuer und Rauch beim Schuss in die Luft; der zielende Bauer mit Feuer und Dampf
const SMOKE = { ...FX, href: `pixel/salute.png?v=${FX.frames}`, columns: FX.frames, rows: 1 };
const GUN = { ...AIM, href: `pixel/aim.png?v=${AIM.columns}` };
const SHOT = { ...SOLO, row: aimRow, at: AIM.at };
export const pixelSheet = UNITS;        // Blatt der Figuren, auch fürs Schlussfenster (notice.js)
const TICK_MS = 250;                    // langsame Bilder der Ruhe: 4 je Sekunde; nachgeschaut wird IDLE_PARTS-mal so oft
const BEAT_MS = 450;                    // Takt der Auswahlklammern und Sterne (pulse)
const S = 100 / UNIT.cell;              // ein Bildpunkt der Figuren = 2 Einheiten des Bretts
const FOOT_Y = 80;                      // Standpunkt im Feld: Mitte, 80 von 100 nach unten
const SPIN_Y = 40;                      // um diese Höhe im Feld dreht sich eine Figur beim Überschlag (etwa ihre Mitte)
// Stern der Lernaufgaben: Bild aus tools/make-pixel-star.mjs, 40 × 40 Punkte zu 2 Einheiten wie die Figuren, Mitte (50, 50)
// star-shine: nur das Innere, ganz hell – liegt über dem Stern und leuchtet im Takt auf
const STAR_IMAGE = 'pixel/star.png', STAR_FLASH = 'pixel/star-white.png', STAR_SHINE = 'pixel/star-shine.png';
// Der Schein hinter dem Stern ist bewusst weich und nicht gerastert: drei Verläufe um die Sternmitte (50, 50), aussen ein
// weiter warmer Hof, darin acht feine Strahlen, innen ein heller Kern. Die Verläufe stehen in starDefs.
// Der Stern selbst verdeckt die Mitte bis etwa 38 Einheiten; die Verläufe bleiben darum bis dort kräftig und laufen erst
// dahinter aus, über den Feldrand hinaus.
const STAR_HALO = 70, STAR_CORE = 44;
// Strahlen: vier lange (gerade) und vier kurze (schräg), jeder eine schmale Raute von der Mitte nach aussen
const STAR_RAYS = Array.from({ length: 8 }, (_, i) => {
  const angle = (i * Math.PI) / 4, reach = i % 2 ? 52 : 72, wide = i % 2 ? 4 : 5.5, at = 0.3;
  const point = (along, side) => `${(50 + Math.cos(angle) * along - Math.sin(angle) * side).toFixed(1)} ${(50 + Math.sin(angle) * along + Math.cos(angle) * side).toFixed(1)}`;
  return `M50 50L${point(reach * at, wide)}L${point(reach, 0)}L${point(reach * at, -wide)}z`;
}).join('');
const STAR_PERIOD = BEAT_MS * 4;        // eine Runde des Scheins = vier Bilder des Sterns
// Funkeln: ein Kreuz aus Punkten zu 2 Einheiten; Mitte (x, y) ungerade, damit es im Raster der Figuren liegt
const twinkle = (x, y) => `M${x - 1} ${y - 5}h2v4h4v2h-4v4h-2v-4h-4v-2h4z`;
const snap = (value) => Math.round(value / S) * S;

// Bild aus einem Blatt mit eigenem Mass (sheet: SMOKE, GUN): gibt show(Spalte, x, y, Blick, Zeile) zurück, x und y = linke
// obere Ecke des Felds; Spalte −1 = unsichtbar
function cell(parent, sheet) {
  const { width, height, anchorX, anchorY } = sheet;
  const box = el('svg', { width: width * S, height: height * S, viewBox: `0 0 ${width} ${height}`, display: 'none' }, parent);
  const turn = el('g', {}, box), image = el('image', { href: sheet.href, width: width * sheet.columns, height: height * sheet.rows, class: 'pixel-art' }, turn);
  let shown = '', at = '';
  return (column, x, y, face, row = 0) => {
    if (`${column}/${row}` !== shown) {
      shown = `${column}/${row}`;
      if (column < 0) box.setAttribute('display', 'none'); else { box.removeAttribute('display'); image.setAttribute('x', -column * width); image.setAttribute('y', -row * height); }
    }
    if (column < 0 || at === `${x}/${y}/${face}`) return;
    at = `${x}/${y}/${face}`;
    box.setAttribute('x', snap(x) + 50 - (face < 0 ? width - anchorX : anchorX) * S);
    box.setAttribute('y', snap(y) + FOOT_Y - anchorY * S);
    if (face < 0) turn.setAttribute('transform', `translate(${width} 0) scale(-1 1)`); else turn.removeAttribute('transform');
  };
}

export class PixelBoard extends Board {
  constructor(svg, options) {
    super(svg, options);
    this.tick = 0;
    this.parts = 0;                     // Aufrufe von breathe mit Arbeit; seen: war das Brett beim letzten Nachfragen zu sehen?
    this.seen = false;
    this.faces = new Map();             // Feld → { face, color, type }: wohin eine Figur nach ihrem Zug schaut
    this.salvo = null;                  // laufender Böllersalut: { shooters, group, frameId, timer }
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.stopSalute(); });
    // Ruhe: die Figuren atmen zeitversetzt; ruht bei verdecktem Tab und ausgeschalteter Bewegung
    setInterval(() => this.breathe(), TICK_MS / IDLE_PARTS);
    // Klammern und Sterne: an der Uhr entlang, damit die Bilder gleichmässig wechseln
    const beat = () => { this.pulse(); setTimeout(beat, BEAT_MS - (performance.now() % BEAT_MS) + 2); };
    beat();
  }

  // Einheit auf einem Feld: Schatten und Bild aus dem Blatt, verschiebbar, mit Blickrichtung
  image(square, piece, parent) {
    const [x, y] = this.xy(square);
    const group = el('g', { class: 'piece unit' });
    group.dataset.square = square;
    const at = el('g', {}, group);
    el('rect', { x: 0, y: 0, width: 100, height: 100, class: 'hit' }, at);
    const frameAt = { x: 50 - UNIT.anchorX * S, y: FOOT_Y - UNIT.anchorY * S, width: UNIT.width * S, height: UNIT.height * S };
    const shadow = el('svg', { ...frameAt, viewBox: `0 0 ${UNIT.width} ${UNIT.height}` }, at);
    const shadowImage = el('image', { href: UNITS, width: SHEET.width, height: SHEET.height, y: -SHADOW_ROW * UNIT.height, class: 'pixel-art' }, shadow);
    const lift = el('g', {}, at);
    const body = el('svg', { ...frameAt, viewBox: `0 0 ${UNIT.width} ${UNIT.height}` }, lift);
    const turn = el('g', {}, body);
    const sheet = el('image', { href: UNITS, width: SHEET.width, height: SHEET.height, class: 'pixel-art' }, turn);
    let pool = null, gun = null, high = 0, quarter = 0;
    // Höhe und Überschlag zusammen: gedreht wird in Vierteln um die Mitte der Figur, so bleibt jeder Bildpunkt im Raster
    const raise = () => lift.setAttribute('transform', `translate(0 ${-high})${quarter ? ` rotate(${quarter * 90} 50 ${SPIN_Y})` : ''}`);
    const unit = {
      piece, frame: -1, face: 0, seed: squareSeed(square), busy: false, wet: -1,
      place(px, py) { at.setAttribute('transform', `translate(${snap(px)} ${snap(py)})`); },
      lift(height) { high = snap(height); raise(); },
      spin(quarters) { quarter = quarters % 4; raise(); },      // Vierteldrehungen im Uhrzeigersinn (Tanz; im Zwischenbild auch Bruchteile)
      // Pfütze unter einer weinenden Figur (Stufe aus puddleAt, −1 = keine): liegt zwischen Schatten und Figur
      puddle(stage) {
        if (stage === unit.wet) return;
        unit.wet = stage;
        if (stage < 0) { pool.remove(); pool = null; return; }
        if (!pool) {
          pool = el('svg', { ...frameAt, viewBox: `0 0 ${UNIT.width} ${UNIT.height}` });
          el('image', { href: UNITS, width: SHEET.width, height: SHEET.height, y: -SHADOW_ROW * UNIT.height, class: 'pixel-art' }, pool);
          at.insertBefore(pool, lift);
        }
        pool.firstChild.setAttribute('x', -PUDDLE[stage] * UNIT.width);
      },
      show(frame, face = unit.face) {
        if (frame !== unit.frame) { unit.frame = frame; sheet.setAttribute('x', -frame * UNIT.width); }
        if (face !== unit.face) {
          unit.face = face;
          // gespiegelt: Bild um seine Mitte wenden und so legen, dass der Standpunkt bleibt
          body.setAttribute('x', face < 0 ? 50 - (UNIT.width - UNIT.anchorX) * S : frameAt.x);
          if (face < 0) turn.setAttribute('transform', `translate(${UNIT.width} 0) scale(-1 1)`); else turn.removeAttribute('transform');
        }
      },
      // Bauer, der mit dem Böller zielt (Zeile aus AIM, −1 = wieder das gewöhnliche Bild)
      aim(row) {
        if (row < 0 && !gun) return;
        body.setAttribute('display', row < 0 ? 'inline' : 'none');
        gun ??= cell(lift, GUN);
        gun(row < 0 ? -1 : AIM.shooter[unit.piece.color], 0, 0, unit.face, row);
      },
      dress(as) {
        unit.piece = as;
        sheet.setAttribute('y', -unitRow(as.color, as.type) * UNIT.height);
        shadowImage.setAttribute('x', -shadowColumn(as.type) * UNIT.width);
      },
      flat(on) { shadowImage.setAttribute('x', -(on ? 3 : shadowColumn(unit.piece.type)) * UNIT.width); },
      visible(on) { body.style.visibility = on ? '' : 'hidden'; },
    };
    group.unit = unit;
    unit.dress(piece);
    unit.place(x, y);
    const kept = this.faces.get(square);
    const face = kept && kept.color === piece.color && kept.type === piece.type ? kept.face : homeFacing(piece.color, this.flipped);
    if (square === this.marks.mate && piece.type === 'k') { unit.busy = true; unit.flat(true); unit.show(DOWN, face); }
    else { unit.show(ANIM.idle[0], face); this.rest(unit, square); }
    if (parent) parent.append(group);
    return group;
  }

  // Verläufe des Scheins, einmal je Brett: Hof (warmes Gold, läuft weich ins Nichts), Kern (fast weiss), Strahlen
  starDefs() {
    if (this.defs) return;
    this.defs = el('defs', {});
    this.svg.prepend(this.defs);
    const gradient = (id, list, attrs = {}) => {
      const node = el('radialGradient', { id, ...attrs }, this.defs);
      for (const [offset, color, opacity] of list) el('stop', { offset, 'stop-color': color, 'stop-opacity': opacity }, node);
    };
    gradient('pxStarHalo', [[0, '#fff6c2', 1], [0.4, '#ffe66e', 1], [0.54, '#ffcf3a', 0.84], [0.68, '#ffab1f', 0.5], [0.8, '#ff9414', 0.24], [0.91, '#ff8610', 0.07], [1, '#ff8610', 0]]);
    gradient('pxStarCore', [[0, '#ffffff', 1], [0.55, '#fffdf0', 0.95], [0.78, '#fff4b4', 0.5], [1, '#ffe680', 0]]);
    gradient('pxStarRay', [[0, '#ffffff', 1], [0.6, '#fffbe0', 0.85], [1, '#ffe27a', 0]], { gradientUnits: 'userSpaceOnUse', cx: 50, cy: 50, r: 72 });
  }

  // Schein: Hof, Strahlen, Kern (von hinten nach vorn)
  starGlow(parent) {
    el('circle', { cx: 50, cy: 50, r: STAR_HALO, class: 'glow halo' }, parent);
    el('path', { d: STAR_RAYS, class: 'glow rays' }, parent);
    el('circle', { cx: 50, cy: 50, r: STAR_CORE, class: 'glow core' }, parent);
  }

  starBody(parent) {
    const body = el('g', { class: 'body' }, parent);
    el('image', { href: STAR_IMAGE, x: 10, y: 10, width: 80, height: 80, class: 'pixel-art' }, body);
    return body;
  }

  // Stern mit weichem Schein und zwei Funkeln. Der Stern selbst wippt und leuchtet in vier Bildern auf (pulse, learn.css),
  // der Schein atmet dazu stufenlos (learn.css px-star-…, nur r und fill-opacity); beide hängen an derselben Uhr und sind
  // je Feld gleich versetzt, darum trägt der Stern --star-t wie im klassischen Brett.
  star(x, y, parent) {
    this.starDefs();
    const shift = (x / 100 + 3 * (y / 100)) % 4;
    const frame = (Math.floor(performance.now() / BEAT_MS) + shift) % 4;
    const group = el('g', { class: 'goal-star', transform: `translate(${x} ${y})`, style: starPhase(x, y, STAR_PERIOD, 4), 'data-o': shift, 'data-f': frame }, parent);
    this.starGlow(group);
    el('image', { href: STAR_SHINE, x: 10, y: 10, width: 80, height: 80, class: 'pixel-art shine' }, this.starBody(group));
    el('path', { d: twinkle(83, 19), class: 'twinkle a' }, group);
    el('path', { d: twinkle(17, 27), class: 'twinkle b' }, group);
  }

  // Stern eingesammelt: Der Schein flammt auf und verweht, ein Lichtring läuft weg; der Stern blitzt weiss auf, steigt in
  // Stufen hoch und zerfällt in Funken
  collectStar(square) {
    const layer = this.layers.fx;
    if (starsCalm() || typeof layer.animate !== 'function') return;
    const [x, y] = this.xy(square);
    const group = el('g', { class: 'star-pop', transform: `translate(${x} ${y})` }, layer);
    // jedes Bild hält, bis das nächste kommt
    const held = (frames) => frames.map((frame) => ({ ...frame, easing: 'step-end' }));
    this.starGlow(group);
    const [halo, rays, core] = group.children;
    play(halo, [{ r: `${STAR_HALO}px`, fillOpacity: 1 }, { r: '94px', fillOpacity: 1, offset: 0.25 }, { r: '106px', fillOpacity: 0 }], { duration: 480, easing: 'ease-out', fill: 'both' });
    play(rays, [{ fillOpacity: 1 }, { fillOpacity: 1, offset: 0.3 }, { fillOpacity: 0 }], { duration: 380, fill: 'both' });
    play(core, [{ r: `${STAR_CORE}px`, fillOpacity: 1 }, { r: '60px', fillOpacity: 0.9, offset: 0.3 }, { r: '68px', fillOpacity: 0 }], { duration: 420, easing: 'ease-out', fill: 'both' });
    const ring = el('circle', { cx: 50, cy: 50, r: 34, class: 'glow ring' }, group);
    play(ring, [{ r: '34px', strokeOpacity: 0.95, strokeWidth: '9px' }, { r: '84px', strokeOpacity: 0, strokeWidth: '2px' }], { duration: 480, easing: 'ease-out', fill: 'both' });
    const body = this.starBody(group);
    play(el('image', { href: STAR_FLASH, x: 10, y: 10, width: 80, height: 80, class: 'pixel-art white' }, body), held([{ opacity: 1 }, { opacity: 0, offset: 0.2 }, { opacity: 0, offset: 0.6 }, { opacity: 1, offset: 0.8 }, { opacity: 1 }]), { duration: 500, fill: 'both' });
    play(body, held([
      { transform: 'translateY(0px)', opacity: 1 }, { transform: 'translateY(-12px)', opacity: 1, offset: 0.2 }, { transform: 'translateY(-24px)', opacity: 1, offset: 0.4 },
      { transform: 'translateY(-36px)', opacity: 1, offset: 0.6 }, { transform: 'translateY(-42px)', opacity: 0.55, offset: 0.8 }, { transform: 'translateY(-48px)', opacity: 0 },
    ]), { duration: 500, fill: 'both' }).onfinish = () => group.remove();
    this.particles(8, (i) => {
      const angle = (i / 8) * Math.PI * 2 + 0.4, reach = i % 2 ? 42 : 60, size = i % 2 ? 6 : 12;
      return {
        attrs: { x: x + 50 - size / 2, y: y + 48 - size / 2, width: size, height: size, class: `star-bit b${i % 3}` },
        frames: [{ transform: 'translate(0px, 0px)', opacity: 1 }, { transform: `translate(${Math.cos(angle) * reach}px, ${Math.sin(angle) * reach - 10}px)`, opacity: 1, offset: 0.75 }, { transform: `translate(${Math.cos(angle) * reach * 1.15}px, ${Math.sin(angle) * reach}px)`, opacity: 0 }],
        duration: 460,
      };
    });
  }

  dragTo(image, x, y) { image.unit.place(x - 50, y - 62); }

  flip(flipped) {
    if (this.flipped !== flipped) { this.faces.clear(); this.stopSalute(); }
    super.flip(flipped);
  }

  drawSquares() {
    const { squares } = this.layers;
    if (!squares.firstChild) el('image', { x: 0, y: 0, width: 800, height: 800, href: `pixel/${SNOW ? 'board-xmas' : WOOD === 'turnier' ? 'board-turnier' : 'board'}.png`, class: 'pixel-art' }, squares);
    this.drawRim();     // Ziffern und Buchstaben stehen im Rahmen (board.js)
  }

  // Ruhe: jede Figur ausser dem Turm wechselt zeitversetzt zwischen zwei Bildern; die gewählte atmet lebhafter. Holzfiguren
  // stehen still (restType), sie kommen hier nur dran, wenn eine noch nicht im Ruhebild steht, zum Beispiel nach dem Tanz. Der
  // Wechsel ist weich: Das Brett schaut IDLE_PARTS-mal je Tick nach, und die Figur geht über Zwischenhaltungen ins neue Bild
  // (units.js idleShare, breathFrame). tick zählt darum in Bruchteilen; wer nur das Ziel braucht, nimmt wie bisher idleFrame.
  // Ob das Brett zu sehen ist, fragt es nur bei jedem vollen Tick (4-mal je Sekunde, wie vor dem weichen Wechsel): Die
  // Abfrage zwingt den Browser, mitten im Bild neu auszumessen. Tanzen oder laufen alle Figuren, oder ist die Bewegung
  // aus, gibt es nichts zu tun und nichts zu fragen.
  breathe() {
    if (document.hidden) return;
    const still = calm(), idle = [];
    for (const image of this.layers.pieces.children) {
      const unit = image.unit;
      if (unit && !unit.busy && (still ? ANIM.breath.includes(unit.frame) : !WOOD || unit.frame !== ANIM.idle[0])) idle.push(image);
    }
    if (!idle.length) return;
    if (this.parts++ % IDLE_PARTS === 0) this.seen = this.svg.getClientRects().length > 0;
    if (!this.seen) return;
    if (!still) this.tick += 1 / IDLE_PARTS;
    for (const image of idle) this.rest(image.unit, image.dataset.square);
  }

  // Ruhebild einer Einheit: mit Bewegung weich (Zwischenhaltung aus idleShare), ohne Bewegung immer aus- oder eingeatmet –
  // auch wenn die Bewegung mitten in einem Wechsel ausgeschaltet wird
  rest(unit, square) {
    const lively = square === this.selected, type = restType(unit.piece.type);
    unit.show(calm() ? idleFrame(this.tick, unit.seed, lively, type) : breathFrame(idleShare(this.tick, unit.seed, lively, type)));
  }

  // Takt der Auswahlklammern (Klasse beat am Brett) und der Sterne (data-f, vier Bilder). Bewusst keine CSS-Animation:
  // Eine laufende transform- oder opacity-Animation hebt Chrome auf eine eigene Ebene, und jede Figur, die darüber liegt,
  // kommt dann ebenfalls auf eine eigene Ebene und wird unscharf gerastert. Statisch geschaltete Werte tun das nicht.
  pulse() {
    if (document.hidden || calm() || !this.svg.getClientRects().length) return;
    const beat = Math.floor(performance.now() / BEAT_MS);
    this.svg.classList.toggle('beat', beat % 2 === 1);
    for (const star of this.svg.querySelectorAll('.goal-star')) star.dataset.f = (beat + Number(star.dataset.o)) % 4;
  }

  // ---------- Zug als Szene ----------
  animate(plan, kind, onLand, onCue) {
    const { pieces, flash } = this.layers;
    if (calm() || typeof requestAnimationFrame !== 'function') { if (onLand) onLand(); return; }
    const scene = planScene(plan, kind, (square) => this.xy(square).map((value) => value / 100), { flipped: this.flipped, mate: this.marks.mate, shot: BAYERN ? SHOT : null, wood: WOOD });
    const find = (square) => pieces.querySelector(`.piece:not(.ghost)[data-square="${square}"]`);
    // geschlagene Figuren bleiben stehen, bis der Schlag ankommt
    const victims = scene.victims.map((victim) => {
      const ghost = this.image(victim.square, victim.piece, null);
      ghost.classList.add('ghost');
      ghost.unit.busy = true;
      ghost.unit.show(ANIM.idle[0], victim.face);
      pieces.prepend(ghost);
      return { victim, ghost };
    });
    const actors = scene.actors.map((actor) => {
      const image = find(actor.to);
      if (!image) return null;
      image.unit.busy = true;
      if (actor.swapAt !== null) image.unit.dress(actor.was);      // Umwandlung: als Bauer laufen
      pieces.append(image);                                        // die laufende Figur liegt oben
      return { actor, image, swapped: false };
    }).filter(Boolean);
    const king = scene.mate ? find(scene.mate.square) : null;
    if (king) { king.unit.flat(false); king.unit.show(ANIM.idle[0]); }
    // Startfeld leuchtet kurz auf, bevor sich die Figur des Gegners bewegt
    if (scene.delay && typeof flash.animate === 'function') for (const { from } of scene.actors.slice(0, 1)) {
      const [x, y] = this.xy(from);
      const glow = el('rect', { x, y, width: 100, height: 100, class: 'mark-from' }, flash);
      play(glow, [{ opacity: 0 }, { opacity: 1, offset: 0.25 }, { opacity: 1, offset: 0.6 }, { opacity: 0 }], { duration: scene.delay + 320, easing: 'steps(6, end)', fill: 'both' });
    }
    this.svg.dataset.scene = kind;

    let fired = 0, frameId = 0, done = false;
    const started = performance.now();
    const cue = (item) => {
      if (item.name === 'aim') item.wait = scene.hitAt + SALUTE.screen - (performance.now() - started);
      if (onCue) onCue(item.name, item);
      if (item.name === 'hit') {
        const from = actorAt(item.from, item.at), [vx, vy] = this.xy(item.square);
        if (item.strike === 'magic' && from) this.bolt(from.x * 100 + 50 + from.face * 44, from.y * 100 + 12, vx + 50, vy + 40);
        this.burst(item.square, item.strike === 'magic' ? 'z' : 's');
      } else if (item.name === 'spark') {
        const from = actorAt(item.from, item.at);
        this.bang(from.x * 100, from.y * 100, from.aim, from.face, started + scene.hitAt);
      } else if (item.name === 'promote') this.shine(item.square);
      else if (item.name === 'land') { for (const { actor } of actors) this.dust(actor.to, actor.style.walk === 'walk' ? 4 : 8); }
      else if (item.name === 'gallop' || item.name === 'grind') this.dust(scene.actors[0].from, 6);
    };
    const draw = (t) => {
      while (fired < scene.cues.length && scene.cues[fired].at <= t) cue(scene.cues[fired++]);
      const mate = scene.mate ? mateAt(scene.mate, t) : null;
      actors.forEach((entry, index) => {
        const { actor, image } = entry, state = actorAt(actor, t), unit = image.unit;
        if (!entry.swapped && actor.swapAt !== null && t >= actor.swapAt) { entry.swapped = true; unit.dress(actor.piece); }
        if (state) { const [kx, ky] = state.kick ? AIM.back[state.aim] : [0, 0]; unit.place(state.x * 100 + kx * state.face * S, state.y * 100 + ky * S); unit.lift(state.lift * 100); unit.show(state.frame, state.face); unit.aim(state.aim); }
        if (mate && !index) {
          if (mate.cheer !== null) { unit.show(mate.cheer); unit.lift(mate.hop * 100); } else if (t >= scene.mate.cheer[1]) { unit.show(ANIM.idle[0]); unit.lift(0); }
        }
      });
      for (const { victim, ghost } of victims) {
        const state = victimAt(victim, t), [x, y] = this.xy(victim.square);
        ghost.unit.place(x + state.x * 100, y + state.y * 100);
        ghost.unit.show(state.frame);
        ghost.unit.visible(state.visible);
        ghost.classList.toggle('hit', state.hit);
        if (state.frame === DOWN) ghost.unit.flat(true);
      }
      if (king && mate && mate.king !== null) { king.unit.show(mate.king); if (mate.king === DOWN) king.unit.flat(true); }
    };
    const land = () => {
      if (done) return;
      done = true;
      cancelAnimationFrame(frameId);
      this.running = null;
      delete this.svg.dataset.scene;
      flash.replaceChildren();
      // wohin die Figuren nach dem Zug schauen, bleibt bis zu ihrem nächsten Zug
      for (const [square, kept] of this.faces) { const piece = this.pieces.get(square); if (!piece || piece.color !== kept.color || piece.type !== kept.type) this.faces.delete(square); }
      for (const actor of scene.actors) { const state = actorAt(actor, scene.total); this.faces.set(actor.to, { face: state ? state.face : actor.face, color: actor.piece.color, type: actor.piece.type }); }
      this.drawPieces();
      if (this.marks.check && !this.marks.mate && fired >= scene.cues.length) this.flinch(this.marks.check);
      if (onLand) onLand();
    };
    const step = (now) => {
      if (done) return;
      // knallt es, zählt die Uhr der Seite wie beim Salut: Feuer, Haltung und Knall laufen dann gleich
      const t = (BAYERN ? performance.now() : now) - started;
      draw(Math.min(t, scene.total));
      if (t >= scene.total) land(); else frameId = requestAnimationFrame(step);
    };
    this.running = { animations: [], land };
    draw(0);
    frameId = requestAnimationFrame(step);
    // falls der Browser die Bilder anhält (verdeckter Tab), geht trotzdem nichts verloren
    const guard = () => {
      if (!this.running || this.running.land !== land) return;
      if (performance.now() - started >= scene.total + 300) this.settle(); else setTimeout(guard, 300);
    };
    setTimeout(guard, scene.total + 400);
  }

  // Schach: der bedrohte König zuckt kurz zusammen
  flinch(square) {
    const image = this.layers.pieces.querySelector(`.piece[data-square="${square}"]`);
    if (!image || typeof image.animate !== 'function') return;
    const unit = image.unit;
    unit.busy = true;
    unit.show(FLINCH);
    play(image, [{ transform: 'translate(-4px, 0px)' }, { transform: 'translate(4px, 0px)' }, { transform: 'translate(-2px, 0px)' }, { transform: 'translate(0px, 0px)' }], { duration: 260, easing: 'steps(4, end)' });
    setTimeout(() => { unit.busy = false; if (image.isConnected) unit.show(idleFrame(this.tick, unit.seed, false, restType(unit.piece.type))); }, 320);
  }

  // ---------- Tanz ----------
  // tanzende Einheit (pose aus danceAt, n = Nummer des Schlags): Ort, Höhe, Bild, Blick und Überschlag; schwere Figuren
  // setzen mit etwas Staub auf. Auch der Staub hält sich an den Takt: Er steht einen Schlag lang still neben dem Fuss und
  // ist beim nächsten Schlag weg. Flöge er wie sonst davon, wechselte dort die Helligkeit öfter als dreimal je Sekunde.
  // Zurück in die Ruhe stellt stopDancing alle Figuren neu aufs Brett.
  dancePose(unit, pose, n) {
    if (unit.puff && unit.thud !== n) this.clearPuff(unit);
    const figure = unit.image.unit, key = `${snap(pose.x * 100)}/${snap(pose.y * 100)}/${snap(pose.lift * 100)}/${pose.frame}/${pose.face}/${pose.turn}`;
    if (key !== unit.key) {
      const [x, y] = this.xy(unit.square);
      if (!unit.key) { figure.busy = true; figure.flat(false); }          // auch ein matter König steht zum Tanzen auf
      unit.key = key;
      figure.place(x + pose.x * 100, y + pose.y * 100);
      figure.lift(pose.lift * 100);
      figure.spin(pose.turn);
      figure.show(pose.frame ?? ANIM.idle[0], pose.face);
    }
    if (pose.thud && unit.thud !== n) { unit.thud = n; unit.puff = this.puff(unit.square, pose.x * 100); }
  }

  // Staub im Tanz: vier Teilchen links und rechts vom Fuss, etwas verweht, ohne Bewegung (shift: so weit steht die
  // Figur neben ihrem Feld)
  puff(square, shift) {
    const [x, y] = this.xy(square);
    return [0, 1, 2, 3].map((i) => {
      const side = i % 2 ? -1 : 1;
      return el('rect', { x: snap(x + shift + 46 + side * (30 + i * 4)), y: snap(y + 80 - (i % 3) * 4), width: 8, height: 8, class: 'dust', opacity: 0.6 }, this.layers.fx);
    });
  }

  clearPuff(unit) {
    for (const dot of unit.puff || []) dot.remove();
    unit.puff = null;
  }

  stopDancing() {
    for (const unit of this.rave?.units ?? []) this.clearPuff(unit);
    super.stopDancing();
  }

  dance(...args) { this.stopSalute(); return super.dance(...args); }
  celebrate(...args) { this.stopSalute(); return super.celebrate(...args); }

  // ---------- Böllersalut (salute.js) ----------
  // eigene Ebene für Feuer und Rauch: über allen Figuren, aber unter einer, die man gerade zieht. Der Rauch der hintersten
  // Bauern steigt über den Brettrand hinaus: Ist die Kopfzeile darüber frei vom Brett, zieht er vor ihr durch, statt an ihrer
  // Kante abgeschnitten zu werden (chessie.css .over-bar); Klicks gehen hindurch
  smokeLayer() {
    const group = el('g', { class: 'layer-salute' }), bar = document.querySelector('.topbar')?.getBoundingClientRect().bottom ?? 0;
    this.svg.parentElement?.classList.toggle('over-bar', this.svg.getBoundingClientRect().top >= bar);
    this.svg.insertBefore(group, this.layers.drag);
    return group;
  }

  // Alle Bauern auf dem Brett schiessen einmal in die Luft. Das Brett bleibt dabei bedienbar: Wer einen Bauern anhebt oder
  // zieht, beendet den Salut nur für ihn, die anderen schiessen fertig. knall(sekunden, shot): für jeden Schuss einmal, kurz
  // vorher, mit der Zeit bis zum Feuer; zurück kommt eine Funktion, die ihn noch absagt. Ohne Bewegung stehen die Figuren still, und es knallt nur. still(): darf es weitergehen?
  salute(knall, still = () => true) {
    this.stopSalute();
    if (document.hidden) return;
    const plan = salutePlan([...this.pieces].filter(([, piece]) => piece.type === 'p').map(([square, { color }]) => { const [x, y] = this.xy(square); return { square, color, col: x / 100, row: y / 100 }; }));
    if (!plan.shots.length) return;
    if (calm() || typeof requestAnimationFrame !== 'function' || !this.svg.getClientRects().length) { for (const shot of plan.shots) knall((shot.at - SALUTE.first) / 1000, shot); return; }
    const group = this.smokeLayer(), clouds = el('g', {}, group), flames = el('g', {}, group);     // aller Rauch hinter allem Feuer
    const shooters = plan.shots.map((shot) => ({ shot, image: null, out: false, gone: false, cancel: null, face: 1, smoke: cell(clouds, SMOKE), glow: cell(flames, SMOKE), front: cell(flames, SMOKE) }));
    const started = performance.now(), salvo = this.salvo = { shooters, group, started, frameId: 0, timer: 0 };
    // die Uhr der Seite, nicht die Zeit des Bilds: Die hinkt nach, wenn der Rechner zu tun hat, und das Feuer käme nach dem Knall
    const step = () => {
      if (this.salvo !== salvo) return;
      const t = performance.now() - started;
      if (t >= plan.end || calm() || !still()) { this.stopSalute(); return; }
      salvo.frameId = requestAnimationFrame(step);
      for (const one of shooters) {
        if (one.gone) continue;
        const { shot } = one, [x, y] = this.xy(shot.square), pose = shooterAt(shot, t);
        if (!one.out) {
          // das Brett zeichnet seine Figuren nach jeder Änderung neu: dann die neue Einheit desselben Felds nehmen
          if (!one.image?.isConnected || one.image.parentNode !== this.layers.pieces) one.image = this.layers.pieces.querySelector(`.piece:not(.ghost)[data-square="${shot.square}"]`);
          const piece = one.image?.unit.piece;
          if (piece?.type !== 'p' || piece.color !== shot.color) { one.out = true; one.image = null; }
        }
        // hat vor seinem Schuss gezogen: kein Knall, kein Feuer
        if (one.out && t < shot.at) { one.gone = true; one.cancel?.(); one.front(-1); continue; }
        if (one.image) {
          const { unit } = one.image, busy = t < shot.lower + SALUTE.lowering;
          one.face = unit.face;
          if (busy) { unit.busy = true; unit.show(pose.frame); unit.place(x, y + pose.kick * S); } else if (unit.busy) { unit.busy = false; this.rest(unit, shot.square); }
        }
        if (!one.cancel && t >= shot.at - SALUTE.ready) one.cancel = knall(Math.max(0, shot.at + SALUTE.screen - t) / 1000, shot);
        const flash = flashAt(shot, t), smoke = smokeAt(shot, t), kick = pose.kick * S;
        one.front(one.out ? -1 : flash.front, x, y + kick, one.face);
        one.glow(one.out ? -1 : flash.glow, x, y + kick, one.face);
        one.smoke(smoke.frame, x + smoke.x * S, y + smoke.y * S, one.face);
      }
    };
    salvo.frameId = requestAnimationFrame(step);
    // hält der Browser die Bilder an, ist trotzdem Schluss
    salvo.timer = setTimeout(() => { if (this.salvo === salvo) this.stopSalute(); }, plan.end + 1000);
  }

  stopSalute() {
    const salvo = this.salvo;
    if (!salvo) return;
    this.salvo = null;
    cancelAnimationFrame(salvo.frameId);
    clearTimeout(salvo.timer);
    salvo.group.remove();
    for (const { image, shot, cancel } of salvo.shooters) {
      if (performance.now() < salvo.started + shot.at) cancel?.();
      if (image?.isConnected && image.unit.busy) { image.unit.busy = false; image.unit.place(...this.xy(shot.square)); this.rest(image.unit, shot.square); }
    }
  }

  // ein einzelner Schuss, wenn ein Bauer schlägt: Feuer und Pulverdampf auf den Gegner zu (x, y: linke obere Ecke des Felds, auf
  // dem der Schütze steht; row: Richtung aus AIM; knall: wann es knallt, performance.now)
  bang(x, y, row, face, knall) {
    const group = this.smokeLayer(), [smoke, glow, front] = [0, 1, 2].map(() => cell(group, GUN)), [kx, ky] = AIM.back[row];
    const step = () => {
      const t = performance.now() - knall, { front: fire, glow: shine, smoke: puff } = aimAt(t), kick = t >= 0 && t < SOLO.kick ? S : 0;
      if (t >= AIM.after || calm() || document.hidden) { group.remove(); return; }
      smoke(puff, x, y, face, row);
      glow(shine, x + kx * face * kick, y + ky * kick, face, row);
      front(fire, x + kx * face * kick, y + ky * kick, face, row);
      requestAnimationFrame(step);
    };
    step();            // noch im selben Bild wie die Haltung des Bauern
  }

  // ---------- Jubel ----------
  // jubelnde Einheit: Bild aus ANIM.jubel und Höhe; ohne pose steht sie wieder in Ruhe (Ablauf: Board.celebrate)
  cheerPose(unit, pose) {
    const figure = unit.image.unit, lift = pose ? snap(pose.lift * 100) : 0;
    figure.busy = Boolean(pose);
    if (unit.lift !== lift) { unit.lift = lift; figure.lift(lift); }
    figure.show(pose?.frame ?? idleFrame(this.tick, figure.seed, false, restType(unit.type)));
  }

  // weinende Einheit: Bild aus ANIM.weep (der matte König liegt: ANIM.sob), darunter eine kleine Pfütze; ohne frame steht
  // sie wieder in Ruhe (der matte König liegt wieder still)
  weepPose(unit, frame, puddle = -1) {
    const figure = unit.image.unit;
    if (!unit.down) figure.busy = frame !== null;
    figure.show(frame ?? (unit.down ? DOWN : idleFrame(this.tick, figure.seed, false, restType(unit.type))));
    figure.puddle(frame === null ? -1 : puddle);
  }

  // Absprung: am Stab von Dame und Läufer sprühen Funken; Aufsetzen: Turm und Springer wirbeln Staub auf.
  // Nur im freien Jubel – im ruhigen Teil entstehen keine neuen Teilchen mehr.
  cheerBeat(unit, up, quiet) {
    if (quiet) return;
    if (!up) { if (CHEER[unit.type].dust) this.dust(unit.square, unit.type === 'r' ? 8 : 4); return; }
    if (unit.type !== 'q' && unit.type !== 'b') return;
    const [x, y] = this.xy(unit.square), face = unit.image.unit.face, tone = this.party.color === 'w' ? 'z' : 's';
    this.particles(4, (i) => ({
      attrs: { x: x + 46 + face * 24, y: y - 26, width: 6, height: 6, class: `spark ${tone}${i % 3}` },
      frames: [{ transform: 'translate(0px, 0px)', opacity: 1 }, { transform: `translate(${(i - 1.5) * 16}px, ${-26 - (i % 2) * 14}px)`, opacity: 1, offset: 0.6 }, { transform: `translate(${(i - 1.5) * 22}px, ${-6 + (i % 2) * 10}px)`, opacity: 0 }],
      duration: 520,
    }));
  }

  // ---------- Effekte ----------
  // Schlag: Funken fliegen vom Feld weg; tone 's' Feuer (Hieb), 'z' Licht (Zauber)
  burst(square, tone = 's') {
    const [x, y] = this.xy(square);
    this.particles(tone === 'z' ? 14 : 10, (i) => {
      const angle = (i / 10) * Math.PI * 2 + 0.3, reach = 30 + (i % 3) * 16, size = i % 2 ? 8 : 12;
      return {
        attrs: { x: x + 50 - size / 2, y: y + 46 - size / 2, width: size, height: size, class: `spark ${tone}${i % 3}` },
        frames: [{ transform: 'translate(0px, 0px)', opacity: 1 }, { transform: `translate(${Math.cos(angle) * reach}px, ${Math.sin(angle) * reach - 8}px)`, opacity: 1, offset: 0.7 }, { transform: `translate(${Math.cos(angle) * reach * 1.2}px, ${Math.sin(angle) * reach + 14}px)`, opacity: 0 }],
        duration: 420,
      };
    });
    // kurzer heller Stern am Treffpunkt
    if (typeof this.layers.fx.animate !== 'function') return;
    const star = el('polygon', { points: [[0, -34], [8, -8], [34, 0], [8, 8], [0, 34], [-8, 8], [-34, 0], [-8, -8]].map(([px, py]) => `${x + 50 + px},${y + 46 + py}`).join(' '), class: `star ${tone}` }, this.layers.fx);
    play(star, [{ opacity: 1 }, { opacity: 1, offset: 0.5 }, { opacity: 0 }], { duration: 170, easing: 'steps(3, end)', fill: 'both' }).onfinish = () => star.remove();
  }

  // Zauber von Läufer und Dame: gezackter Blitz vom Stab zum Gegner
  bolt(x1, y1, x2, y2) {
    if (typeof this.layers.fx.animate !== 'function') return;
    const length = Math.hypot(x2 - x1, y2 - y1) || 1, nx = -(y2 - y1) / length, ny = (x2 - x1) / length, parts = 6;
    const points = [];
    for (let i = 0; i <= parts; i++) {
      const side = i === 0 || i === parts ? 0 : (i % 2 ? 1 : -1) * (10 + (i * 7) % 9);
      points.push(`${snap(x1 + ((x2 - x1) * i) / parts + nx * side)},${snap(y1 + ((y2 - y1) * i) / parts + ny * side)}`);
    }
    for (const cls of ['bolt outer', 'bolt inner']) {
      const line = el('polyline', { points: points.join(' '), class: cls }, this.layers.fx);
      play(line, [{ opacity: 1 }, { opacity: 0.3, offset: 0.35 }, { opacity: 1, offset: 0.6 }, { opacity: 0 }], { duration: 230, easing: 'steps(5, end)', fill: 'both' }).onfinish = () => line.remove();
    }
  }

  // Umwandlung: Lichtsäule über dem Feld, Funken steigen auf
  shine(square) {
    if (typeof this.layers.fx.animate !== 'function') return;
    const [x, y] = this.xy(square);
    for (const [inset, cls] of [[14, 'shine outer'], [30, 'shine inner']]) {
      const beam = el('rect', { x: x + inset, y: y - 110, width: 100 - inset * 2, height: 200, class: cls }, this.layers.fx);
      play(beam, [{ opacity: 0 }, { opacity: 1, offset: 0.2 }, { opacity: 1, offset: 0.55 }, { opacity: 0 }], { duration: 520, easing: 'steps(7, end)', fill: 'both' }).onfinish = () => beam.remove();
    }
    this.particles(10, (i) => ({
      attrs: { x: x + 10 + ((i * 37) % 80), y: y + 70 - ((i * 13) % 30), width: 8, height: 8, class: `spark s${i % 2}` },
      frames: [{ transform: 'translate(0px, 0px)', opacity: 1 }, { transform: `translate(0px, ${-70 - (i % 4) * 22}px)`, opacity: 0 }],
      duration: 480 + (i % 3) * 90,
    }));
  }

  // Aufsetzen: etwas Staub links und rechts vom Fuss
  dust(square, count = 4) {
    const [x, y] = this.xy(square);
    this.particles(count, (i) => {
      const side = i % 2 ? -1 : 1, far = 18 + (i % 4) * 9;
      return {
        attrs: { x: x + 46 + side * 22, y: y + 82, width: 8, height: 8, class: 'dust' },
        frames: [{ transform: 'translate(0px, 0px)', opacity: 0.9 }, { transform: `translate(${side * far}px, ${-6 - (i % 3) * 5}px)`, opacity: 0 }],
        duration: 300,
      };
    });
  }
}
