// Ein Zug in englischen Worten, getippt: „the b-pawn takes c4“, „knight from b1 to d2“, „castle on the queenside“. Nur für die englische
// Fassung (findTypedMove in judge.js). Wer zieht, was geschlagen wird und woher die Figur kommt, wird auseinandergehalten: „pawn takes
// knight on c6“ ist nie ein Zug des Springers. Geraten wird nicht: Bei einem fremden Wort oder mehreren solchen Zügen kommt null.
const PIECES = { pawn: 'p', knight: 'n', bishop: 'b', rook: 'r', queen: 'q', king: 'k', n: 'n', r: 'r', q: 'q', k: 'k' };
const PIECE = '(?:pawn|knight|bishop|rook|queen|king)\\b', IS_PIECE = new RegExp(`^${PIECE}$`, 'i');
const TAKES = /^(x|takes?|taking|captur(?:e|es|ing))$/, PROMOTES = /^(promot(?:e|es|ing|ion|ed)|becom(?:es|ing)|equals|as)$/;
const SMALL = /^(to|on|at|onto|into|the|my|moves?|goes|jumps|and|it|for)$/, NOBODY = /\b(it|moves?|goes|jumps)\b/;
const SIDE = "(king'?s? ?side|queen'?s? ?side|short|long)";
const CASTLE = new RegExp(`^(?:king )?(?:${SIDE} )?castl(?:e|es|ing|ed)(?: (?:on |to )?(?:the )?${SIDE})?$`);
const WORDS = /\b(pawn|knight|bishop|rook|queen|king|takes?|taking|capture|captures|capturing|to|on|from|goes|moves|my|the|x)\b|\bcastl|\bpromot/i;
const PASSANT = /[\s,(]*\b(?:as )?(e\.?\s?p|en[\s-]?passant)\.?\)?$/i;
// [Linie oder Feld] Figur [Linie oder Feld] Zielfeld – oder: schlägt [Linie] [Figur] Zielfeld, schlägt [Linie] Figur – [from …] [Figur] [= [Figur]]
const SENTENCE = /^(?:([fs])??(p))?(r?[fs])??(?:(s)|(x)(?:(f)??(p)??(s)|(f)?(p)))(r[fs])?(p)?(?:(=)(p)?|(p))?$/;
const LONGEST = 100;

// was um den Zug herum steht: „1. e4“, „play e4“, „rook a8, check!“
export const tidyMove = (text) => {
  let words = text.slice(0, LONGEST + 1).replace(/\s+/g, ' ').replace(/[’‘´`]/g, "'").replace(/[–—]/g, '-').replace(/^ ?\d+([ .]*\. ?| (?=[a-z]))/i, '').replace(/^ ?((please|i|i'll|let'?s|play|move|push|advance) )+/i, '').trim();
  for (let before = ''; before !== words;) { before = words; words = words.replace(/[\s,;.!?+#]+$/, '').replace(/[\s,;(]+(?:with |and )?(check ?mate|mate|check|please)\)?$/i, ''); }
  return words;
};

// Die Teile des Satzes; castle: die Rochade mit ihrer Seite; null: kein Zug, den man versteht; undefined: Zeichen wie „Nf3“ oder „exd5“
function readMove(text) {
  if (text.length > LONGEST) return null;
  const said = text.replace(/([a-h][1-8])(e\.?p\.?)$/i, '$1 $2').replace(/\ben[\s-]?passant (?:(?:on|to|at) )?([a-h][1-8])$/i, '$1 en passant');
  const passant = PASSANT.test(said), long = said.match(/^([NBRQK]) ?([a-h][1-8]) ?(-|x)? ?([a-h][1-8])$/i);
  if (!passant && !long && !WORDS.test(said)) return undefined;
  // „take e5 with the knight“
  const words = (long ? `${long[1].toUpperCase()} ${long[2]} ${long[3] === '-' ? '' : long[3] || ''} ${long[4]}` : said.replace(PASSANT, '')).replace(/[(),;:]/g, ' ').trim().replace(/^(takes?|taking|captur\w+) (.*) with (.*)$/i, '$3 takes $2');
  const plain = words.toLowerCase().replace(/[\s-]+/g, ' ').replace(/^(my|the) /, '');
  if (/\bcastl/.test(plain)) { const side = plain.match(CASTLE); return side && { castle: side[1] || side[2] || '' }; }

  // „the a-pawn“ und „a-pawn“ meinen die a-Linie, „a pawn“ ist der Artikel; „queen's pawn“ steht auf der d-Linie;
  // „takes the a8 rook“ sagt, was dort steht
  const raw = words.replace(new RegExp(`\\b([a-h])-(?=${PIECE})`, 'gi'), '$1 file ').replace(new RegExp(`\\b(?:the|my) a (?=${PIECE})`, 'gi'), 'a file ').replace(/-/g, ' ').replace(new RegExp(`\\b(takes?|captur\\w+|x) (?:on )?the ([a-h][1-8]) (${PIECE})`, 'i'), '$1 $3 $2')
    .replace(/\b(king|queen)(?:'?s)? (?=pawn\b)/gi, (_, side) => (/^k/i.test(side) ? 'e file ' : 'd file ')).replace(/=/g, ' equals ')
    // zusammengeschrieben: „bxc4“, „Ng1“, „bd2“, „b7b8“, „b8queen“; auseinander: „f 3“
    .replace(/\b([a-h][1-8]?|[nbrqk])x(?=[a-h][1-8])/gi, '$1 x ').replace(/\bx(?=[a-h][1-8])/gi, 'x ').replace(/\b([NBRQK])(?=[a-h](?:[1-8]|\b))/g, '$1 ').replace(/\b([nrqk])(?=[a-h][1-8])/gi, '$1 ').replace(/\b([a-h])(?=[a-h][1-8])/gi, '$1 ')
    .replace(/([a-h][1-8])(?=[a-z]{4,}|[nbrq]\b|[a-h][1-8])/gi, '$1 ').replace(/\b([a-h]) +([1-8])\b/gi, '$1$2').trim().split(/\s+/).filter(Boolean);
  let kinds = '';
  const values = [], add = (kind, value) => { kinds += kind; values.push(value); };
  for (const [at, word] of raw.entries()) {
    const low = word.toLowerCase(), next = raw[at + 1] || '', last = kinds.at(-1);
    if (/^[a-h][1-8]$/.test(low)) add('s', low);
    else if (low in PIECES) add('p', PIECES[low]);
    // ein grosses B ist der Läufer, ausser als Linie: „B-pawn“, „B knight“, „rook B takes c4“
    else if (low === 'b' && (last === '=' || (word === 'B' && !IS_PIECE.test(next) && !IS_PIECE.test(raw[at - 1] || '') && !/^file$/i.test(next)))) add('p', 'b');
    else if ((low === 'a' && IS_PIECE.test(next)) || (low === 'as' && last === '=')) continue;
    else if (/^[a-h]$/.test(low)) add('f', low);
    else if (TAKES.test(low)) add('x', low);
    else if (PROMOTES.test(low)) add('=', low);
    else if (low === 'from') add('r', low);
    else if (!(SMALL.test(low) || (low === 'file' && last === 'f'))) return null;
  }
  // „jumps to f3“: Wer zieht, steht nicht da; ein Feld allein („to f3“) ist der Bauer
  if (/^s/.test(kinds) && !/[pfs]/.test(kinds.slice(1)) && NOBODY.test(plain)) return null;
  // die Teile stehen der Reihe nach da: jedem seinen Wert geben
  const split = (pattern) => { const parts = kinds.match(pattern); let read = 0; return parts && parts.slice(1).map((part) => { if (!part) return undefined; read += part.length; return values[read - 1]; }); };
  // „promote to a queen on b8“, „pawn promotes on b8“
  const early = split(/^(f)?(p)?(=)(p)?(s)$/);
  if (early) return { piece: early[1] || 'p', places: [early[0]], equals: early[2], wish: early[3], to: early[4] };
  // „en passant“ braucht kein Zielfeld: „the e-pawn takes en passant“ (ein Feld allein ist das Ziel)
  const bare = passant && kinds !== 's' && split(/^([fs])?(p)?(x)?$/);
  if (bare) return { piece: bare[1] || 'p', places: [bare[0]], passant };
  const parts = split(SENTENCE);
  if (!parts) return null;
  const [before, mover, after, quiet, takes, file, target, square, fileAlone, alone, behind, tail, equals, wish, second] = parts;
  // „e takes d5“ und „e4“: Eine Linie oder ein Feld allein meint den Bauern
  const piece = mover || (/^[a-h]$/.test(after || '') || (!after && !takes) ? 'p' : undefined);
  return { piece, places: [before, after, behind], takes, file: file || fileAlone, victim: target || alone, to: quiet || square, tail, equals: equals || second, wish: wish || second, passant };
}

// Die neue Figur, wenn der Satz sie nennt. „pawn takes a8 rook“, und dort steht ein Turm: Das kann beides heissen, da fragt das Fenster
function newPiece({ victim, takes, tail, equals, wish }, move) {
  if (equals) return wish;
  return tail && !(takes && !victim && tail === move.captured) ? tail : undefined;
}

const only = (list) => (list.length === 1 ? list[0] : null);
export function wordedMove(text, moves) {
  // „b to b4“, „b b4“: zuerst der b-Bauer, wenn er kann; sonst liest es sich wie „bb4“, das ist der Läufer
  const line = text.match(/^b(?: (?:to|on) | ?- ?| )([a-h][1-8])$/);
  if (line) { const there = moves.filter((move) => move.to === line[1] && move.promotion !== 'r' && move.promotion !== 'b' && move.promotion !== 'n'); return there.find((move) => move.piece === 'p' && move.from[0] === 'b') || only(there.filter((move) => move.piece === 'b')); }
  const said = readMove(text);
  if (!said) return said;
  if (said.castle !== undefined) {
    const castling = (flag) => moves.find((move) => move.flags.includes(flag)) || null;
    return /^(queen|long)/.test(said.castle) ? castling('q') : castling('k') || (said.castle ? null : castling('q'));
  }
  const { piece, places, takes, file: where, victim, to, tail, equals, passant } = said;
  const found = moves.filter((move) => (!piece || move.piece === piece) && (!to || move.to === to) && (!takes || move.captured) && (!victim || move.captured === victim) && (!where || move.to[0] === where) && (!passant || move.flags.includes('e'))
    && places.every((place) => !place || move.from.startsWith(place))
    // am Schluss die neue Figur („pawn takes a8 knight“) oder die geschlagene („rook takes e5 pawn“); ohne neue die Dame
    && (move.promotion ? move.promotion === (newPiece(said, move) || 'q') && !(equals && tail && tail !== move.captured) : !equals && (!tail || (takes && !victim && move.captured === tail))));
  return only(found);
}

// Nennt die Eingabe die neue Figur? Sonst fragt das Fenster
export function namesNewPiece(text, move) {
  const tidy = tidyMove(text), said = readMove(tidy);
  return said ? Boolean(newPiece(said, move)) : /[1-8][\s=(]*[qrbn]\)?$/i.test(tidy);
}
