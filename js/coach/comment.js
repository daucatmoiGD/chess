// What the coach says. Every statement comes from the board or the engine's lines.
import { Chess } from '../../vendor/chess.js';
import { detectMotifs, hangingPieces, playUci, pvToSan, NAME } from './tactics.js';
import { strategicPlans } from './features.js';

const OPENERS = { brilliant: 'Brilliant!', great: 'Great find!', best: 'Excellent — that is the best move.', excellent: 'Very nice.',
  good: 'Good move.', book: 'That is a known opening move.', inaccuracy: 'Hmm, not quite.', mistake: 'Careful, that was a mistake.', blunder: 'Oh no, that is a blunder.' };
export const opener = (kind) => OPENERS[kind];
export const isBad = (kind) => ['inaccuracy', 'mistake', 'blunder'].includes(kind);

/** Key ideas only: the main reason plus the better move (at most two short points). */
export function keyPoints(points, limit = 2) {
  const main = points.filter((p) => !/^(Evaluation |The engine slightly)/.test(p));
  const better = main.find((p) => /^(The best move was|Better was|Missed opportunity)/.test(p));
  const urgent = main.find((p) => /^(You are in check|Watch out|The problem|You missed|This allows|There is a tactic)/.test(p));
  return [...new Set([urgent, better, ...main].filter(Boolean))].slice(0, better ? Math.max(limit, 2) : limit);
}

/** Comment on the opponent's move: what it does and what the player should watch. */
export function opponentComment(fenBefore, uci, position) {
  const { game, move } = playUci(fenBefore, uci);
  const you = game.turn();
  const points = [];
  if (game.inCheck()) points.push('You are in check.');
  if (move.captured) points.push(`It captured your ${NAME[move.captured]} on ${move.to}.`);
  detectMotifs(fenBefore, uci).filter((m) => m.id !== 'mate').forEach((m) => points.push(m.text));
  const before = new Set(hangingPieces(fenBefore, you).map((p) => p.square));
  for (const p of hangingPieces(game.fen(), you).slice(0, 2)) {
    points.push(`${before.has(p.square) ? 'Your' : 'Watch out: your'} ${NAME[p.type]} on ${p.square} can be won.`);
  }
  if (position?.lines.length) {
    const chance = detectMotifs(game.fen(), position.lines[0].pv[0], position.lines[0].pv);
    if (chance.length) points.push('There is a tactic for you here. Look for it, or press Hint.');
  }
  if (!points.length) points.push(`No immediate threat. ${strategicPlans(game.fen(), you)[0]}`);
  return { title: `I played ${move.san}.`, points };
}

/** Turns notation into words for speech output. */
export function spoken(text) {
  const names = { K: 'king', Q: 'queen', R: 'rook', B: 'bishop', N: 'knight' };
  return text
    .replace(/O-O-O/g, 'castles long').replace(/O-O/g, 'castles short')
    .replace(/\b([KQRBN])([a-h1-8]?)(x?)([a-h][1-8])/g, (_, p, from, x, to) => `${names[p]} ${from} ${x ? 'takes ' : ''}${to}`)
    .replace(/\b([a-h])x([a-h][1-8])/g, '$1 takes $2').replace(/\+/g, ' check').replace(/#/g, ' checkmate');
}
export const sanOf = (fen, uci) => pvToSan(fen, [uci])[0];
export const pieceAt = (fen, square) => NAME[new Chess(fen).get(square)?.type];
