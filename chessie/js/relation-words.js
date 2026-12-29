// Was neben dem Brett steht, wenn die Maus auf einer Figur liegt („Angriff und Deckung zeigen“, hover-view.js). Nur zum Lesen, nichts davon wird
// gesprochen. Rein, ohne DOM. Auf Englisch ist jede Figur „it“; die Sätze stehen in js/en/app.js.
import { isEnglish, t, tr } from './lang.js';
import { PIECE, VALUE } from './judge.js';
import { levelOf } from './relations.js';

const EN = isEnglish(), she = (type) => type === 'q';
const er = (type) => (EN ? 'it' : she(type) ? 'sie' : 'er'), ihn = (type) => (EN ? 'it' : she(type) ? 'sie' : 'ihn');
const upper = (text) => text[0].toUpperCase() + text.slice(1), Er = (type) => upper(er(type));
// „der Springer auf f3“, „dein Springer auf f3“, „deinen Springer“
const the = ({ type, square }) => (EN ? `${PIECE[type].den} on ${square}` : `${PIECE[type].der.replace('D', 'd')} auf ${square}`);
const your = ({ type, square }) => `${PIECE[type].dein} ${EN ? 'on' : 'auf'} ${square}`;
const yours = (type) => (EN ? PIECE[type].dein : `${she(type) ? 'deine' : 'deinen'} ${PIECE[type].den.slice(4)}`);
const short = ({ type, square }) => `${PIECE[type].name} ${square}`;
const names = (list) => list.map((one) => (one.behind ? `${short(one)} ${tr`(hinter ${short(one.behind)})`}` : short(one)));
const and = (items) => (items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} ${t('und')} ${items.at(-1)}`);

// Der eine Satz, auf den es ankommt: { label, sign, tone, text }. mine: deine Figur
// sign: 'safe' | 'covered' | 'care' | 'open' (du könntest sie schlagen, und niemand schlägt zurück) | 'swap' (Tausch) | null (kein Zeichen auf dem Brett)
// tone: 'good' | 'warn' | 'bad' | '' (einfach so)
function verdict({ type, attackers: all, able, loses, hold }, mine) {
  // Du stehst im Schach: Es zählt nur, wer jetzt wirklich schlagen darf
  const attackers = !mine && hold && able.length ? able : all, level = levelOf(type, attackers), open = attackers.filter(({ free }) => free), one = open[0] || attackers[0], many = attackers.length > 1;
  if (type === 'k' && attackers.length) { const who = upper(and(attackers.map(mine ? the : your))); return { label: t('Schach'), sign: 'care', tone: mine ? 'bad' : 'warn', text: many ? tr`${who} greifen ihn an.` : tr`${who} greift ihn an.` }; }
  if (type === 'k' || level === 'none') return { label: t('Sicher'), sign: 'safe', tone: mine ? 'good' : '', text: tr`Niemand greift ${ihn(type)} an.` };
  if (!mine && hold && !able.length) return { label: t('Noch nicht'), sign: null, tone: '', text: t('Zuerst muss dein König aus dem Schach.') };
  if (level === 'free') return mine
    ? { label: t('Vorsicht'), sign: 'care', tone: 'bad', text: tr`${upper(the(one))} könnte ${ihn(type)} schlagen, und du kannst nicht zurückschlagen.` }
    : { label: t('Ungedeckt'), sign: 'open', tone: 'good', text: tr`${upper(your(one))} könnte ${ihn(type)} schlagen, und niemand schlägt zurück.` };
  if (level === 'cheaper' && (mine || loses)) return mine
    ? { label: t('Vorsicht'), sign: 'care', tone: 'warn', text: many ? tr`${Er(type)} ist zwar gedeckt, aber ein Angreifer ist weniger wert.` : tr`${Er(type)} ist zwar gedeckt, aber der Angreifer ist weniger wert.` }
    : { label: t('Guter Tausch'), sign: 'swap', tone: 'good', text: many ? t('Der Gegner könnte zurückschlagen, aber einer deiner Angreifer ist weniger wert.') : t('Der Gegner könnte zurückschlagen, aber dein Angreifer ist weniger wert.') };
  // gedeckt, und doch geht beim Abtauschen etwas verloren (mehr Angreifer als Decker, auch einer hinter dem anderen)
  if (loses) return mine
    ? { label: t('Vorsicht'), sign: 'care', tone: 'warn', text: tr`${Er(type)} ist zwar gedeckt, aber wenn der Gegner dort weiter schlägt, verlierst du mehr als er.` }
    : { label: t('Guter Tausch'), sign: 'swap', tone: 'good', text: tr`${Er(type)} ist zwar gedeckt, aber wenn du dort weiter schlägst, verliert der Gegner mehr als du.` };
  return { label: t('Gedeckt'), sign: 'covered', tone: 'warn', text: mine ? tr`${Er(type)} ist angegriffen, aber du könntest zurückschlagen.` : tr`${Er(type)} ist angegriffen, aber der Gegner könnte zurückschlagen.` };
}

// „zwischen deinem Turm e1 und dem gegnerischen König“; pin.by steht auf der Seite, die fesselt
function between(type, pin, mine) {
  const by = { type: pin.type, square: pin.by }, m = she(by.type) ? 'r' : 'm';
  const who = EN ? (mine ? `the opponent's ${PIECE[by.type].den.slice(4)} on ${by.square}` : your(by)) : `${mine ? `de${m} gegnerischen` : `deine${m}`} ${PIECE[by.type].name} auf ${by.square}`;
  return mine ? tr`${PIECE[type].der} ist gefesselt: ${Er(type)} steht zwischen ${who} und deinem König.` : tr`${PIECE[type].der} ist gefesselt: ${Er(type)} steht zwischen ${who} und dem gegnerischen König.`;
}

// Warum sie nicht (überall hin) ziehen darf; '' wenn es nichts zu sagen gibt
function why({ type, pin, idle, hold, turn, moves, takes, attackers }, mine) {
  const none = !moves.length && !takes.length, tied = (reason) => [reason, pin ? between(type, pin, mine) : ''].filter(Boolean).join(' ');
  // eine Seite steht im Schach: Das zählt zuerst, die Fesselung sieht man auf dem Brett trotzdem
  if (hold) return tied(mine ? t('Der Gegner steht im Schach und muss zuerst antworten.') : attackers.length ? '' : t('Zuerst muss dein König aus dem Schach.'));
  if (idle === 'check') return tied(mine ? t('Dein König steht im Schach, und diese Figur kann ihm gerade nicht helfen.') : t('Der gegnerische König steht im Schach, und diese Figur kann ihm gerade nicht helfen.'));
  if (idle === 'helpless') return t('Er kann nicht ausweichen. Eine andere Figur muss helfen.');
  if (type === 'k' && none) return idle === 'exposed' ? t('Er kann nirgends hin: Auf jedem freien Feld stünde er im Schach.') : t('Er kann gerade nirgends hin.');
  if (pin && none) return mine ? tr`${Er(type)} ist gefesselt: Ginge ${er(type)} weg, stünde dein König im Schach.` : tr`${Er(type)} ist gefesselt: Ginge ${er(type)} weg, stünde der gegnerische König im Schach.`;
  if (pin) return mine ? tr`${Er(type)} ist gefesselt und darf nur auf dieser Linie ziehen, sonst stünde dein König im Schach.` : tr`${Er(type)} ist gefesselt und darf nur auf dieser Linie ziehen, sonst stünde der gegnerische König im Schach.`;
  return !none ? '' : turn ? tr`${Er(type)} ist eingeklemmt und kann gerade nicht ziehen.` : tr`${Er(type)} ist eingeklemmt und kann nicht ziehen.`;
}

// wer nur nach dem Schlagen im Vorbeigehen zurückschlägt, steht getrennt am Schluss
function cover(list) {
  const plain = names(list.filter((one) => !one.passing)).join(', '), late = names(list.filter((one) => one.passing)).join(', ');
  return !late ? plain : plain ? tr`${plain}, beim Schlagen im Vorbeigehen auch ${late}` : tr`${late} (nur beim Schlagen im Vorbeigehen)`;
}

const squaresOf = (list) => list.map(({ square }) => square);
// info: relations(); you: deine Farbe. { title, rows: [{ kind, label, text, squares }], why, verdict: { label, sign, tone, text } }
// kind: 'move' | 'take' | 'attacker' | 'defender' | 'held' (gefesselt) | 'guard'. Zeilen ohne Inhalt fehlen, ausser „gedeckt von niemandem“
export function relationWords(info, you) {
  const mine = info.color === you, { type, square, turn, moves, takes, attackers, defenders, guards, heldAttackers, heldDefenders } = info;
  const rows = [], add = (kind, label, text, squares) => rows.push({ kind, label, text, squares });
  if (moves.length) add('move', turn ? t('kann ziehen') : t('könnte ziehen'), moves.length === 1 ? t('1 Feld') : tr`${moves.length} Felder`, moves);
  if (takes.length) add('take', turn ? t('kann schlagen') : t('könnte schlagen'), takes.map((one) => (one.free ? tr`${short(one)} (ungedeckt)` : short(one))).join(', '), squaresOf(takes));
  if (attackers.length) add('attacker', t('angegriffen von'), names(attackers).join(', '), squaresOf(attackers));
  if (type !== 'k') add('defender', t('gedeckt von'), cover(defenders) || t('niemandem'), squaresOf(defenders));
  if (heldAttackers.length) { const who = and(names(heldAttackers)); add('held', t('gefesselt'), heldAttackers.length > 1 ? tr`${who} können ${ihn(type)} nicht schlagen` : tr`${who} kann ${ihn(type)} nicht schlagen`, squaresOf(heldAttackers)); }
  if (heldDefenders.length) { const who = and(names(heldDefenders)); add('held', t('gefesselt'), heldDefenders.length > 1 ? tr`${who} können ${ihn(type)} nicht decken` : tr`${who} kann ${ihn(type)} nicht decken`, squaresOf(heldDefenders)); }
  if (guards.length) add('guard', t('deckt selbst'), cover(guards), squaresOf(guards));
  const whose = EN ? (mine ? 'Your' : "Opponent's") : `${mine ? 'Dein' : 'Gegnerische'}${she(type) ? (mine ? 'e' : '') : mine ? '' : 'r'}`, name = EN ? PIECE[type].den.slice(4) : PIECE[type].name;
  return { title: tr`${whose} ${name} auf ${square}`, rows, why: why(info, mine), verdict: verdict(info, mine) };
}

// Figur gewählt, Maus auf einem ihrer Zugfelder: { title, label, sign, tone, text, rows }. Gesagt wird nur, was auf diesem Feld und mit den eigenen
// Figuren gleich danach geschieht, nicht ob der Zug gut ist. Zahlen: was Figuren wert sind, wie in der Lektion „Was Figuren wert sind“
export function landingWords({ castle, moved, type, to, captured, takers, level, check, mate, stale, leaves, net }) {
  const queen = moved === 'p' && type !== 'p', title = castle ? tr`Rochade: König nach ${to}` : queen ? tr`Bauer nach ${to}, wird zur Dame` : tr`${PIECE[type].name} nach ${to}`;
  const rows = takers.length ? [{ kind: 'attacker', label: t('könnte dort schlagen'), text: names(takers).join(', '), squares: squaresOf(takers) }] : [];
  if (mate) return { title, label: t('Matt'), sign: 'safe', tone: 'good', text: t('Das ist matt. Damit gewinnst du die Partie.'), rows };
  if (stale) return { title, label: t('Patt'), sign: 'care', tone: 'bad', text: t('Danach kann der Gegner nicht mehr ziehen und steht nicht im Schach. Die Partie endet unentschieden.'), rows };
  const free = level === 'free', one = free ? takers.find((taker) => taker.free) : takers[0], text = castle ? [t('Der Turm springt mit.')] : [];
  if (captured) {
    text.push(queen ? tr`Du schlägst ${PIECE[captured].den}, und dein Bauer wird zur Dame.` : one ? tr`Du schlägst ${PIECE[captured].den}.` : tr`Du schlägst ${PIECE[captured].den}, und niemand schlägt zurück.`);
    if (queen && !one) text.push(t('Niemand schlägt zurück.'));
  } else if (queen) text.push(t('Dein Bauer wird zur Dame.'));
  if (one && (captured || queen)) { const whom = captured && !queen ? yours(type) : ihn(type); text.push(free ? tr`Danach könnte ${the(one)} ${whom} schlagen.` : tr`Danach könnte ${the(one)} ${whom} schlagen, aber du könntest zurückschlagen.`); }
  else if (one) text.push(free ? tr`${upper(the(one))} könnte ${ihn(type)} dort schlagen, und du könntest nicht zurückschlagen.` : tr`${upper(the(one))} könnte ${ihn(type)} dort schlagen, aber du könntest zurückschlagen.`);
  else if (!captured) text.push(castle ? t('Niemand greift deinen König dort an.') : tr`Dort kann ${ihn(type)} niemand schlagen.`);
  if (one && free && captured) text.push(tr`Du bekommst ${VALUE[captured]} und gibst vielleicht ${VALUE[moved]} her.`);
  else if (one && free && queen) text.push(t('Dann ist der Bauer weg.'));
  else if (one && !free && (captured || queen || net < 0) && !leaves.length) text.push(net > 0 ? t('Beim ganzen Tausch bekommst du mehr, als du hergibst.') : net < 0 ? t('Beim ganzen Tausch gibst du mehr her, als du bekommst.') : t('Beim ganzen Tausch bekommt ihr beide gleich viel.'));
  if (leaves.length) text.push(tr`Aber dann könnte ${the(leaves[0].by)} ${yours(leaves[0].type)} auf ${leaves[0].square} schlagen.`);
  if (check) text.push(t('Das gibt Schach.'));
  const [label, sign, tone] = net < 0 ? [t('Vorsicht'), 'care', 'bad']
    : captured && !one && !leaves.length ? [t('Ungedeckt'), 'open', 'good']
    : one && (captured || queen) || leaves.length ? (net > 0 ? [t('Guter Tausch'), 'swap', 'good'] : [t('Tausch'), 'swap', 'warn'])
    : one ? [t('Gedeckt'), 'covered', 'warn'] : [t('Feld sicher'), 'safe', 'good'];
  return { title, label, sign, tone, text: text.join(' '), rows };
}
