// Turns engine results + board facts into teaching text. Moves and variations shown here come only
// from the game itself or from the engine's principal variations.
import { Chess } from '../../vendor/chess.js';
import { detectMotifs, hangingPieces, materialSwing, pvToSan, numberedLine, playUci, NAME } from './tactics.js';
import { kingSafety, activity, pawnStructure, strategicPlans } from './features.js';
import { talk } from './voice.js';
import { formatScore } from '../analysis/classify.js';

function standing(win, mate, color) {
  if (mate !== null) return mate ? 'you have a forced mate' : 'you are getting mated';
  if (win >= 80) return 'you are winning';
  if (win >= 62) return 'you are clearly better';
  if (win >= 44) return 'the game is roughly balanced';
  if (win >= 20) return 'you are clearly worse';
  return 'you are losing';
}
const mateFor = (s, color) => (s.type === 'mate' ? (s.value === 0 ? !Object.is(s.value, -0) : s.value > 0) === (color === 'w') : null);

function openingHabits(entry, fenAfter) {
  const out = [], { move } = entry;
  const num = +entry.fenBefore.split(' ')[5];
  if (num > 12) return out;
  const game = new Chess(entry.fenBefore);
  const undeveloped = activity(game, move.color).undeveloped;
  if (move.piece === 'q' && num <= 6 && undeveloped.length >= 3) out.push('Bringing the queen out early lets the opponent gain time by attacking it.');
  if (move.piece === 'k' && !/O-O/.test(move.san)) out.push('Moving the king gives up castling and leaves it exposed.');
  if (move.piece === 'p' && 'ah'.includes(move.from[0]) && undeveloped.length >= 2) out.push('A flank pawn move does not help development or the centre.');
  if (move.piece === 'p' && 'fg'.includes(move.from[0]) && !kingSafety(new Chess(fenAfter), move.color).castled) out.push('Pushing pawns in front of an uncastled king creates weaknesses.');
  const home = move.color === 'w' ? '1' : '8';
  if ('nb'.includes(move.piece) && move.from[1] !== home && undeveloped.length >= 2 && !move.captured) out.push('Moving the same piece again while others wait at home costs time.');
  return out;
}

function positionalChanges(entry, fenAfter) {
  const out = [], c = entry.move.color;
  const a = new Chess(entry.fenBefore), b = new Chess(fenAfter);
  const k0 = kingSafety(a, c), k1 = kingSafety(b, c);
  if (/O-O/.test(entry.move.san)) out.push('Castling secures the king and connects the rooks.');
  else if (!k1.endgame && k0.castled && k1.shield < k0.shield) out.push('It weakens the pawn cover around your king.');
  if (activity(b, c).undeveloped.length < activity(a, c).undeveloped.length) out.push('It develops a new piece.');
  const c0 = activity(a, c).center, c1 = activity(b, c).center;
  if (c1 - c0 >= 2) out.push('It increases your control of the centre.');
  if (c0 - c1 >= 2) out.push('It gives up some control of the centre.');
  const s0 = pawnStructure(a, c), s1 = pawnStructure(b, c);
  if (s1.doubled.length > s0.doubled.length) out.push('It leaves you with doubled pawns.');
  if (s1.isolated.length > s0.isolated.length) out.push('It creates an isolated pawn.');
  if (s1.passed.length > s0.passed.length) out.push('It creates a passed pawn, a long-term asset.');
  return out;
}

/** entry: a reviewed move from analysis/review.js */
export function explainMove(entry) {
  const { fenBefore, move, cls, bestUci, bestPv, replyPv, before, after } = entry;
  const color = move.color;
  const fenAfter = playUci(fenBefore, move.from + move.to + (move.promotion || '')).game.fen();
  const playedUci = move.from + move.to + (move.promotion || '');
  const bestSan = bestUci ? pvToSan(fenBefore, [bestUci])[0] : null;
  const bad = ['inaccuracy', 'mistake', 'blunder'].includes(cls.kind);
  const points = [], lines = [];
  const playedIsBest = playedUci === bestUci;
  const motifs = detectMotifs(fenBefore, playedUci, playedIsBest ? bestPv : [playedUci, ...replyPv]);
  const verdictText = { brilliant: 'a brilliant, sound sacrifice', great: 'a great move — the only one that keeps this level of advantage',
    best: "the engine's first choice", excellent: 'an excellent move', good: 'a reasonable move', book: 'a known opening move',
    inaccuracy: 'an inaccuracy', mistake: 'a mistake', blunder: 'a serious blunder' }[cls.kind];
  const summary = `${move.san} is ${verdictText}. Evaluation ${formatScore(before)} → ${formatScore(after)}; now ${standing(cls.after, mateFor(after, color), color)}.`;

  if (bad) {
    const reply = replyPv[0] ? playUci(fenAfter, replyPv[0]) : null;
    if (reply) {
      const replyMotifs = detectMotifs(fenAfter, replyPv[0], replyPv);
      points.push(replyMotifs.length ? `The problem: the opponent can answer ${reply.move.san}. ${replyMotifs.map((m) => m.text).join(' ')}`
        : `The opponent's strongest reply is ${reply.move.san}.`);
      const hung = hangingPieces(fenAfter, color)[0];
      if (hung && reply.move.to === hung.square) points.push(`Your ${NAME[hung.type]} on ${hung.square} is left without enough protection.`);
      if (materialSwing(fenAfter, replyPv) >= 2) points.push('In the engine line you end up losing material.');
    }
    if (mateFor(after, color) === false) points.push(`This allows a forced mate in ${Math.abs(after.value) || 0}.`);
    if (mateFor(before, color) === true && mateFor(after, color) !== true) points.push(`You missed a forced mate starting with ${bestSan}.`);
    if (bestUci && !playedIsBest) {
      const best = detectMotifs(fenBefore, bestUci, bestPv);
      if (best.length) points.push(`Missed opportunity: ${bestSan}. ${best.map((m) => m.text).join(' ')}`);
      else if (materialSwing(fenBefore, bestPv) >= 2) points.push(`Missed opportunity: ${bestSan} wins material in the engine line.`);
      else points.push(`Better was ${bestSan}.`);
    }
  } else {
    motifs.forEach((m) => points.push(m.text));
    if (!playedIsBest && bestSan) points.push(`The engine slightly prefers ${bestSan}.`);
  }
  const habits = openingHabits(entry, fenAfter);
  const positional = positionalChanges(entry, fenAfter);
  const positive = /^(It develops|It increases|It creates a passed|Castling)/;
  points.push(...(bad ? habits : []), ...positional.filter((t) => !bad || !positive.test(t)));
  if (!points.length) points.push('A quiet move that keeps the structure and balance of the position intact.');

  if (bestUci && !playedIsBest) lines.push({ label: 'Better', text: numberedLine(fenBefore, pvToSan(fenBefore, bestPv)) });
  lines.push({ label: playedIsBest ? 'Main line' : 'After your move', text: numberedLine(fenBefore, [move.san, ...pvToSan(fenAfter, replyPv, 7)]) });

  let advice = null;
  if (bad) {
    if (/loses|material|without enough|forks|wins material|skewers|pins/.test(points.join(' '))) advice = 'Before every move, check all opponent checks, captures and threats — and whether each of your pieces stays defended.';
    else if (/mate/.test(points.join(' '))) advice = 'When kings are exposed, calculate every check first, for both sides.';
    else if (habits.length) advice = 'In the opening: fight for the centre, develop knights and bishops, castle early.';
    else advice = `Think about the plan first. ${strategicPlans(fenBefore, color)[0]}`;
  }
  const reply = replyPv[0] ? playUci(fenAfter, replyPv[0]) : null;
  const weak = hangingPieces(fenAfter, color)[0];
  const mine = mateFor(after, color);
  const speech = talk({ kind: cls.kind, seed: fenBefore + playedUci, bestSan, playedIsBest, advice,
    reply: reply?.move.san || null,
    replyMotifs: bad && reply ? detectMotifs(fenAfter, replyPv[0], replyPv).map((m) => m.text) : [],
    hung: bad && weak && reply?.move.to === weak.square ? { name: NAME[weak.type], square: weak.square } : null,
    losesMaterial: bad && !!reply && materialSwing(fenAfter, replyPv) >= 2,
    allowsMate: mine === false, missedMate: mateFor(before, color) === true && mine !== true,
    bestIdea: bad && bestUci && !playedIsBest ? detectMotifs(fenBefore, bestUci, bestPv).map((m) => m.text) : [],
    bestWins: bad && !!bestUci && !playedIsBest && materialSwing(fenBefore, bestPv) >= 2,
    motifs: bad ? [] : motifs.map((m) => m.text), habits, positional, win: cls.after, mate: mine });
  return { summary, points, lines, advice, speech };
}
