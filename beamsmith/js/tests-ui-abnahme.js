// Abnahme 1 (13.12.), Fund 3 – Stufe „Erklärt“: Der dunkle Hinweis zum Glied einer Gleichung (#termTip, js/app.js)
// und das blaue Fenster zum Formelzeichen (.sym-tip-pop, shared/term-tips.js) liegen nie übereinander. Vorher kamen
// beide unter das Zeichen (z. B. A_x in ΣH = 0), das blaue verdeckte den dunklen fast ganz.
// Die Lage rechnet termTipSpot in js/app.js. app.js richtet beim Laden die Seite ein und lässt sich darum weder in
// Node noch in tests.html einbinden: Die Prüfung liest die reine Funktion aus dem Quelltext und rechnet damit in
// Bildschirm-Pixeln nach – mit den am Desktop und am Handy gemessenen Lagen und mit Zufallsfällen.
//   uiAbnahmeChecks()          Node (tools/run-web-tests.mjs): liest js/app.js als Datei; im Browser leer, dort
//   uiAbnahmeBrowserChecks()   tests.html: liest js/app.js per fetch (gleiche Prüfungen)

const nodeFs = typeof window === 'undefined' ? globalThis.process?.getBuiltinModule?.('node:fs') ?? null : null;

// Quelltext einer Funktion auf oberster Ebene (endet mit „}“ am Zeilenanfang)
function functionText(source, name) {
  const start = source.indexOf(`\nfunction ${name}(`);
  if (start < 0) return null;
  const end = source.indexOf('\n}\n', start);
  return end < 0 ? null : source.slice(start + 1, end + 2);
}

// Pseudozufall mit festem Startwert: jeder Lauf prüft dieselben Fälle
function random(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

const rect = (left, top, right, bottom) => ({ left, top, right, bottom });
const tipRect = (spot, size) => rect(spot.left, spot.top, spot.left + size.w, spot.top + size.h);
// Abstand zweier Rechtecke mindestens gap (sonst überdecken oder berühren sie sich)
const apart = (a, b, gap = 4) => a.right <= b.left - gap + 1e-9 || a.left >= b.right + gap - 1e-9 || a.bottom <= b.top - gap + 1e-9 || a.top >= b.bottom + gap - 1e-9;
const show = (spot) => (spot ? `${Math.round(spot.left)}/${Math.round(spot.top)}` : 'unsichtbar');
// bisherige Lage am Zeiger (vor Fund 3)
const oldSpot = ({ size, pointer, view }) => {
  const left = Math.max(8, Math.min(view.w - size.w - 8, pointer.x + 14));
  let top = pointer.y + 18;
  if (top + size.h > view.h - 8) top = Math.max(8, pointer.y - size.h - 12);
  return { left, top };
};
// Fenster zum Formelzeichen wie shared/term-tips.js place(): mittig unter dem Zeichen, ohne Platz darüber
const popFor = (symbol, w, h, view) => {
  const left = Math.max(8, Math.min((symbol.left + symbol.right) / 2 - w / 2, view.w - w - 8));
  let top = symbol.bottom + 6;
  if (top + h > view.h - 8 && symbol.top - h - 6 >= 8) top = symbol.top - h - 6;
  return rect(left, top, left + w, top + h);
};

function checksFromSource(source) {
  const checks = [];
  const add = (ok, text) => checks.push({ ok: !!ok, text });
  const text = functionText(source, 'termTipSpot');
  if (!text) {
    add(false, 'js/app.js: Funktion termTipSpot (Lage des Glied-Hinweises neben dem Fenster zum Formelzeichen) fehlt');
    return checks;
  }
  let spotOf;
  try {
    spotOf = new Function(`${text}\nreturn termTipSpot;`)();
  } catch (error) {
    add(false, `termTipSpot lässt sich nicht für sich auswerten (braucht sie etwas aus app.js?): ${error.message}`);
    return checks;
  }

  // Desktop 1280 × 900, ΣH = 0: Glied „A_x“ (nur das Formelzeichen), gemessen am Stand vor der Korrektur
  const view = { w: 1280, h: 900 };
  const sym = rect(679, 469, 701, 490);
  const pointer = { x: 690, y: 479.5 };
  const size = { w: 230, h: 30 };
  const pop = rect(530, 496, 850, 571);
  const before = oldSpot({ size, pointer, view });
  add(!apart(tipRect(before, size), pop, 0), `Vorher (1280, A_x): Hinweis ${show(before)} lag auf dem blauen Fenster ${pop.left}/${pop.top}`);
  const plain = spotOf({ size, pointer, view, term: sym, pop: null });
  add(plain && plain.left === before.left && plain.top === before.top, `Ohne blaues Fenster: Hinweis wie bisher rechts unter dem Zeiger (${show(plain)}, bisher ${show(before)})`);
  const open = spotOf({ size, pointer, view, term: sym, pop, topLimit: 66 });
  add(open && apart(tipRect(open, size), pop) && tipRect(open, size).bottom <= sym.top - 4, `Blaues Fenster unter A_x: Hinweis ${show(open)} über dem Glied, frei von Fenster und Zeichen`);
  const aside = spotOf({ size, pointer, view, term: sym, pop: rect(950, 300, 1270, 375), topLimit: 66 });
  add(aside && aside.left === before.left && aside.top === before.top, `Blaues Fenster anderswo (nicht am Zeiger): Hinweis bleibt am Zeiger (${show(aside)})`);

  // Glied unten im Fenster: blaues Fenster über dem Zeichen; unter dem Glied ist kein Platz → über das Fenster
  const symLow = rect(679, 872, 701, 893);
  const popHigh = rect(530, 791, 850, 866);
  const low = spotOf({ size, pointer: { x: 690, y: 882.5 }, view, term: symLow, pop: popHigh, topLimit: 66 });
  add(low && apart(tipRect(low, size), popHigh) && low.top >= 8 && low.top + size.h <= view.h - 8, `Glied unten im Fenster, blaues Fenster darüber: Hinweis ${show(low)} frei und im Bild`);

  // Glied gleich unter der klebenden Kopfzeile (Unterkante 111 px): nicht auf die Kopfzeile, sondern unter das Fenster
  const termTop = rect(700, 120, 800, 145);
  const popTop = rect(569, 149, 889, 224);
  const big = { w: 420, h: 47 };
  const top = spotOf({ size: big, pointer: { x: 728, y: 132 }, view, term: termTop, pop: popTop, topLimit: 115 });
  add(top && top.top >= 115 && apart(tipRect(top, big), popTop), `Glied unter der Kopfzeile: Hinweis ${show(top)} unter dem blauen Fenster, nicht auf der Kopfzeile`);

  // Handy 375 × 812 mit Schrift 150 %: gemessene Grössen (Hinweis 312 × 44, Fenster 363 × 140), Sprungleiste 56 px
  const phone = { w: 375, h: 812 };
  const symPhone = rect(185, 396, 215, 426);
  const popPhone = rect(12, 432, 375, 572);
  const phoneSize = { w: 312, h: 44 };
  const tap = spotOf({ size: phoneSize, pointer: { x: 200, y: 411 }, view: phone, term: symPhone, pop: popPhone, topLimit: 60 });
  add(tap && apart(tipRect(tap, phoneSize), popPhone) && tap.top >= 60, `Handy 150 %, A_x angetippt: Hinweis ${show(tap)} über dem Glied, Fenster darunter frei`);
  // dazu die schwebende Skizze oben (Zeiger in der unteren Hälfte): Hinweis unter das blaue Fenster statt auf die Skizze
  const peekPhone = rect(14, 70, 361, 400);
  const tapPeek = spotOf({ size: phoneSize, pointer: { x: 200, y: 411 }, view: phone, term: symPhone, pop: popPhone, peek: peekPhone, topLimit: 60 });
  add(tapPeek && apart(tipRect(tapPeek, phoneSize), popPhone) && apart(tipRect(tapPeek, phoneSize), peekPhone), `… mit schwebender Skizze oben: Hinweis ${show(tapPeek)} frei von Fenster und Skizze`);
  // kein Platz frei von beiden: lieber auf der Skizze als unsichtbar (nie auf dem blauen Fenster)
  const peekWide = rect(14, 70, 361, 760);
  const tapFull = spotOf({ size: phoneSize, pointer: { x: 200, y: 411 }, view: phone, term: symPhone, pop: popPhone, peek: peekWide, topLimit: 60 });
  add(tapFull && apart(tipRect(tapFull, phoneSize), popPhone), `… Skizze fast bildfüllend: Hinweis ${show(tapFull)} sichtbar, frei vom blauen Fenster`);

  // sehr kleines Fenster: kein freier Platz → Hinweis unsichtbar, solange das blaue Fenster offen ist
  const tiny = spotOf({ size: { w: 300, h: 60 }, pointer: { x: 130, y: 80 }, view: { w: 320, h: 260 }, term: rect(120, 70, 150, 95), pop: rect(8, 100, 312, 250) });
  add(tiny === null, `Kein freier Platz (320 × 260, Fenster fast so gross): Hinweis wartet unsichtbar (${show(tiny)})`);

  // Zufallsfälle: Desktop, Tablet, Handy, mit und ohne Schrift-Zoom, mit und ohne schwebende Skizze
  const rnd = random(20261213);
  const views = [{ w: 1920, h: 1080 }, { w: 1280, h: 900 }, { w: 768, h: 1024 }, { w: 375, h: 812 }, { w: 320, h: 700 }];
  let cases = 0;
  let sameBad = 0;
  let free = 0;
  let peekFree = 0;
  let peekCases = 0;
  let hidden = 0;
  let hiddenMiddle = 0;
  const bad = [];
  for (let i = 0; i < 2000; i++) {
    const v = views[i % views.length];
    const z = [1, 1.2, 1.5][Math.floor(rnd() * 3)];
    const s = { w: Math.min(v.w - 16, (150 + rnd() * 270) * z), h: (28 + rnd() * 30) * z };
    const tw = (20 + rnd() * 100) * z;
    const th = (20 + rnd() * 10) * z;
    const tl = 8 + rnd() * (v.w - tw - 16);
    const tt = 8 + rnd() * (v.h - th - 16);
    const term = rect(tl, tt, tl + tw, tt + th);
    const p = { x: tl + rnd() * tw, y: tt + rnd() * th };
    const limit = [8, 60, 115][Math.floor(rnd() * 3)];
    // schwebende Skizze wie showFigurePeek: rechts unten, bei Zeiger in der unteren Hälfte oben
    const pkw = Math.min(760, v.w - 28);
    const pkh = Math.min(v.h * 0.42 + 28, pkw * 0.5 + 28);
    const peek = rnd() < 0.5 ? null : (p.y > v.h / 2 ? rect(v.w - 14 - pkw, limit + 10, v.w - 14, limit + 10 + pkh) : rect(v.w - 14 - pkw, v.h - 14 - pkh, v.w - 14, v.h - 14));
    cases++;
    // ohne blaues Fenster: wie bisher
    const was = oldSpot({ size: s, pointer: p, view: v });
    const now = spotOf({ size: s, pointer: p, view: v, term, pop: null, peek, topLimit: limit });
    if (!now || now.left !== was.left || now.top !== was.top) sameBad++;
    // mit offenem Fenster zum Zeichen unter dem Zeiger
    const pw = Math.min(320 * z, v.w - 16);
    const pop = popFor(term, pw, (60 + rnd() * 80) * z, v);
    const spot = spotOf({ size: s, pointer: p, view: v, term, pop, peek, topLimit: limit });
    if (!spot) {
      hidden++;
      if (tt > v.h / 3 && tt + th < (v.h * 2) / 3 && v.h >= 700) hiddenMiddle++;
      continue;
    }
    const r = tipRect(spot, s);
    const inside = r.top >= 8 - 1e-9 && r.bottom <= v.h - 8 + 1e-9 && r.left >= 8 - 1e-9 && r.right <= v.w - 8 + 1e-9;
    if (apart(r, pop) && inside) free++;
    else if (bad.length < 3) bad.push(`${v.w}×${v.h} z ${z}: Hinweis ${show(spot)} ${Math.round(s.w)}×${Math.round(s.h)}, Fenster ${Math.round(pop.left)}/${Math.round(pop.top)}`);
    if (peek && !apart(tipRect(was, s), pop)) {
      peekCases++;
      if (apart(r, peek)) peekFree++;
    }
  }
  add(!sameBad, `${cases} Zufallsfälle ohne blaues Fenster: Hinweis wie bisher am Zeiger${sameBad ? ` – ${sameBad} anders` : ''}`);
  add(free + hidden === cases && !bad.length, `${cases} Zufallsfälle mit offenem Fenster: ${free} frei daneben, ${hidden} unsichtbar, keiner darauf oder aus dem Bild${bad.length ? ` – z. B. ${bad.join('; ')}` : ''}`);
  add(!hiddenMiddle, `Glied im mittleren Drittel des Bildschirms: der Hinweis ist immer sichtbar (unsichtbar: ${hiddenMiddle})`);
  add(peekCases > 0 && peekFree >= peekCases * 0.9, `Ausweichen bei schwebender Skizze: in ${peekFree} von ${peekCases} Fällen auch die Skizze frei`);

  // eingebaut: positionTip legt mit termTipSpot und wartet auf einem Formelzeichen auf das blaue Fenster (kein
  // Sprung), ein Beobachter legt neu, wenn es auf- oder zugeht, hideTerm macht den Hinweis wieder sichtbar
  const place = functionText(source, 'positionTip') || '';
  const hover = functionText(source, 'initTermHover') || '';
  const hide = functionText(source, 'hideTerm') || '';
  const showTermText = functionText(source, 'showTerm') || '';
  add(place.includes('termTipSpot(') && place.includes("querySelector('.sym-tip-pop')") && place.includes("closest('.sym-tip')") && /setTimeout\([\s\S]{0,120}?, 400\)/.test(place),
    'positionTip: Lage aus termTipSpot; auf einem Formelzeichen erscheint der Hinweis erst mit dem blauen Fenster (höchstens 400 ms)');
  add(/new MutationObserver\([\s\S]{0,200}?positionTip\(\)/.test(hover) && /attributeFilter: \['hidden', 'style'\]/.test(hover),
    'initTermHover: Geht das blaue Fenster auf oder zu oder wandert es, wird der Hinweis sofort neu gelegt');
  add(showTermText.indexOf('showFigurePeek(event)') >= 0 && showTermText.indexOf('showFigurePeek(event)') < showTermText.indexOf('positionTip(event)'),
    'showTerm: erst die schwebende Skizze, dann der Hinweis (er kennt ihre Lage)');
  add(hide.includes("style.visibility = ''") && hide.includes('clearTimeout(tipWait)'), 'hideTerm: der Hinweis ist beim nächsten Glied wieder sichtbar, kein Warten bleibt hängen');
  return checks;
}

// Abnahme 2 (13.12.), O2-8 – Stufe „Erklärt“: Die schwebende Skizze (#figurePeek) stand stur gegenüber dem Zeiger
// und war bis 42 % der Fensterhöhe gross. Stand die überfahrene Gleichung etwa in Fenstermitte, deckte sie deren
// oberen Rand ab (1280 × 800, „Träger mit Kragarm“, ΣM(B) = 0: Skizze 62…428 px, Zeile ab 418 px). Die Lage rechnet
// figurePeekSpot in js/app.js; geprüft wie oben mit der reinen Funktion aus dem Quelltext, in Bildschirm-Pixeln.
function peekChecksFromSource(source) {
  const checks = [];
  const add = (ok, text) => checks.push({ ok: !!ok, text });
  const text = functionText(source, 'figurePeekSpot');
  if (!text) {
    add(false, 'js/app.js: Funktion figurePeekSpot (Lage der schwebenden Skizze neben der überfahrenen Zeile) fehlt');
    return checks;
  }
  let spotOf;
  try {
    spotOf = new Function(`${text}\nreturn figurePeekSpot;`)();
  } catch (error) {
    add(false, `figurePeekSpot lässt sich nicht für sich auswerten (braucht sie etwas aus app.js?): ${error.message}`);
    return checks;
  }
  // Rechteck der Skizze zu einem Ergebnis (oben ab top, unten bis bottom)
  const peekBox = (spot, top, bottom) => (spot.atTop ? { top, bottom: top + spot.height } : { top: bottom - spot.height, bottom });
  const freeOf = (box, line, gap = 4) => box.bottom <= line.top - gap + 1e-9 || box.top >= line.bottom + gap - 1e-9;
  const span = (box) => `${Math.round(box.top)}…${Math.round(box.bottom)}`;
  // bisherige Lage: gegenüber dem Zeiger, volle Höhe
  const oldPeek = ({ view, top, bottom, pointerY, height }) => (pointerY > view.h / 2 ? { atTop: true, height } : { atTop: false, height });

  // gemessen (Abnahme 2, Bild s4u_1280_T2): 1280 × 800, Kopfzeile bis 52 px, Skizze 366 px hoch, Zeile 418…446 px
  const view = { h: 800 };
  const top = 62;
  const bottom = 786;
  const line = { top: 418, bottom: 446 };
  const measured = { view, top, bottom, line, pointerY: 431, height: 366 };
  const before = peekBox(oldPeek(measured), top, bottom);
  add(!freeOf(before, line, 0), `Vorher (1280 × 800, ΣM(B) in Fenstermitte): Skizze ${span(before)} px lag auf der Zeile ${span(line)} px`);
  const now = spotOf(measured);
  const nowBox = now && peekBox(now, top, bottom);
  add(now && freeOf(nowBox, line) && nowBox.top >= top - 1e-9 && nowBox.bottom <= bottom + 1e-9 && now.height >= 0.9 * 366,
    `Jetzt: Skizze ${now ? span(nowBox) : 'weg'} px, frei von der Zeile, im Bild, kaum kleiner (${now ? Math.round(now.height) : 0} statt 366 px)`);
  // Zeile oben bzw. unten im Fenster: alles wie bisher (gegenüber, volle Höhe)
  for (const [y, where] of [[160, 'oben'], [700, 'unten']]) {
    const c = { view, top, bottom, line: { top: y - 14, bottom: y + 14 }, pointerY: y, height: 366 };
    const was = oldPeek(c);
    const is = spotOf(c);
    add(is && is.atTop === was.atTop && is.height === was.height, `Zeile ${where} im Fenster: Skizze wie bisher ${was.atTop ? 'oben' : 'unten'} in voller Höhe`);
  }
  // ohne Zeile (keine Gleichung mehr unter dem Zeiger): wie bisher
  const bare = spotOf({ view, top, bottom, line: null, pointerY: 431, height: 366 });
  add(bare && bare.atTop === true && bare.height === 366, 'Ohne überfahrene Zeile: Skizze wie bisher gegenüber dem Zeiger');
  // zu wenig Platz auf beiden Seiten: lieber keine als eine winzige oder eine auf der Zeile
  const tight = spotOf({ view: { h: 360 }, top: 62, bottom: 346, line: { top: 170, bottom: 230 }, pointerY: 200, height: 200, minHeight: 150 });
  add(tight === null, `Kleines Fenster (360 px hoch, Zeile in der Mitte): keine Skizze (${tight ? 'doch eine' : 'keine'})`);

  // Zufallsfälle: Desktop, Tablet, Handy, mit Schrift-Zoom, Kopfzeile/Sprungleiste verschieden hoch
  const rnd = random(20261213 + 8);
  const views = [{ w: 1920, h: 1080 }, { w: 1280, h: 800 }, { w: 1280, h: 900 }, { w: 768, h: 1024 }, { w: 375, h: 812 }, { w: 320, h: 700 }];
  let cases = 0;
  let onLine = 0;
  let outside = 0;
  let grown = 0;
  let changed = 0;
  let hiddenMiddle = 0;
  let oldOnLine = 0;
  for (let i = 0; i < 3000; i++) {
    const v = views[i % views.length];
    const z = [1, 1.3, 1.5][Math.floor(rnd() * 3)];
    const limit = [0, 52, 60, 111][Math.floor(rnd() * 4)];
    const t = limit + 10;
    const b = v.h - 14 * z;
    const pkw = Math.min(760, v.w - 28);
    const height = Math.min(v.h * 0.42, pkw * (0.3 + rnd() * 0.4)) + 30 * z;
    const lh = (22 + rnd() * 40) * z;
    const lt = limit + rnd() * (v.h - limit - lh);
    const ln = { top: lt, bottom: lt + lh };
    const c = { view: v, top: t, bottom: b, line: ln, pointerY: lt + rnd() * lh, height, minHeight: 150 * z };
    cases++;
    const was = oldPeek(c);
    const wasFree = freeOf(peekBox(was, t, b), ln, 8);
    if (!wasFree) oldOnLine++;
    const is = spotOf(c);
    if (!is) {
      if (v.h >= 800 && lt > v.h / 3 && lt + lh < (v.h * 2) / 3) hiddenMiddle++;
      continue;
    }
    const box = peekBox(is, t, b);
    if (!freeOf(box, ln)) onLine++;
    if (box.top < t - 1e-9 || box.bottom > b + 1e-9) outside++;
    if (is.height > height + 1e-9) grown++;
    if (wasFree && (is.atTop !== was.atTop || is.height !== was.height)) changed++;
  }
  add(oldOnLine > 0 && !onLine && !outside, `${cases} Zufallsfälle: Skizze nie auf der überfahrenen Zeile (vorher ${oldOnLine}), immer im Bild${onLine || outside ? ` – ${onLine} auf der Zeile, ${outside} ausserhalb` : ''}`);
  add(!changed, `… wo die Skizze die Zeile schon frei liess, steht sie wie bisher${changed ? ` – ${changed} anders` : ''}`);
  add(!grown, `… sie wird nur kleiner, nie grösser${grown ? ` – ${grown} grösser` : ''}`);
  add(!hiddenMiddle, `… Fenster ab 800 px Höhe, Gleichung im mittleren Drittel: Skizze immer da (fehlt: ${hiddenMiddle})`);

  // eingebaut: showFigurePeek misst die Höhe, legt mit figurePeekSpot, verkleinert oder blendet aus
  const show = functionText(source, 'showFigurePeek') || '';
  add(show.includes('figurePeekSpot(') && show.includes('line: peekLine()') && /if \(!spot\) \{\s*peek\.hidden = true;/.test(show) && show.includes('copy.style.maxHeight = `${Math.max(0, svgHeight'),
    'showFigurePeek: Lage aus figurePeekSpot mit der überfahrenen Zeile; ohne Platz keine Skizze, sonst nötigenfalls verkleinert');
  const lineText = functionText(source, 'peekLine') || '';
  add(lineText.includes("closest('.katex-display, .katex, tr')"), 'peekLine: frei bleibt die ganze Gleichung bzw. die Tabellenzeile des Glieds');
  return checks;
}

export function uiAbnahmeChecks() {
  if (typeof window !== 'undefined') return [];
  if (!nodeFs) return [{ ok: false, text: 'Node ohne process.getBuiltinModule: js/app.js lässt sich nicht lesen (Node ab 20.16 bzw. 22.3)' }];
  return checksFromSource(nodeFs.readFileSync(new URL('./app.js', import.meta.url), 'utf8'));
}

export async function uiAbnahmeBrowserChecks() {
  try {
    const response = await fetch('js/app.js', { cache: 'no-store' });
    return checksFromSource(await response.text());
  } catch (error) {
    return [{ ok: false, text: `js/app.js nicht geladen: ${error && error.message ? error.message : error}` }];
  }
}

export function peekAbnahmeChecks() {
  if (typeof window !== 'undefined') return [];
  if (!nodeFs) return [{ ok: false, text: 'Node ohne process.getBuiltinModule: js/app.js lässt sich nicht lesen (Node ab 20.16 bzw. 22.3)' }];
  return peekChecksFromSource(nodeFs.readFileSync(new URL('./app.js', import.meta.url), 'utf8'));
}

export async function peekAbnahmeBrowserChecks() {
  try {
    const response = await fetch('js/app.js', { cache: 'no-store' });
    return peekChecksFromSource(await response.text());
  } catch (error) {
    return [{ ok: false, text: `js/app.js nicht geladen: ${error && error.message ? error.message : error}` }];
  }
}
