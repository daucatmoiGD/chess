// Playing styles choose among engine candidate moves that are close to the best one.
import { playUci, detectMotifs, VALUE } from '../coach/tactics.js';
import { kingSafety, activity, pawnStructure } from '../coach/features.js';

const WINDOW = 60; // centipawns a style may give up
const cpOf = (l) => (l.scoreType === 'mate' ? (l.score > 0 ? 100000 - l.score : -100000 - l.score) : l.score);
const dist = (a, b) => Math.max(Math.abs(a.charCodeAt(0) - b.charCodeAt(0)), Math.abs(a[1] - b[1]));

export function styleScore(fen, uci, style) {
  const { game, move } = playUci(fen, uci);
  const us = move.color, them = us === 'w' ? 'b' : 'w';
  const enemyKing = kingSafety(game, them).square, myKing = kingSafety(game, us);
  switch (style) {
    case 'aggressive': return (game.inCheck() ? 3 : 0) + (7 - dist(move.to, enemyKing)) * 0.6 + kingSafety(game, them).attackers + (move.captured ? 1 : 0)
      + ((us === 'w' ? move.to[1] - move.from[1] : move.from[1] - move.to[1]) > 0 ? 1 : 0);
    case 'defensive': return myKing.shield * 1.5 - myKing.attackers * 2 + (/O-O/.test(move.san) ? 4 : 0)
      + (move.captured ? VALUE[move.captured] * 0.5 : 0) + (7 - dist(move.to, myKing.square)) * 0.3;
    case 'positional': { const p = pawnStructure(game, us), a = activity(game, us);
      return a.center + a.squares * 0.15 - p.doubled.length * 2 - p.isolated.length * 2 - a.undeveloped.length * 1.5; }
    case 'tactical': return detectMotifs(fen, uci).length * 4 + (move.captured ? 2 : 0) + (game.inCheck() ? 2 : 0) + game.moves().length * -0.02;
    default: return 0;
  }
}

/** lines: engine MultiPV lines (side-to-move scores). Returns a UCI move. */
export function chooseMove(fen, lines, bestmove, { style, variety }, random = Math.random) {
  if (!lines.length || (style === 'balanced' && !variety)) return bestmove;
  const best = cpOf(lines[0]);
  if (lines[0].scoreType === 'mate') return bestmove;
  const window = style === 'balanced' ? variety : Math.max(WINDOW, variety);
  const pool = lines.filter((l) => best - cpOf(l) <= window);
  if (pool.length < 2) return bestmove;
  const scored = pool.map((l) => ({ uci: l.pv[0], s: (style === 'balanced' ? 0 : styleScore(fen, l.pv[0], style)) - (best - cpOf(l)) / 25
    + (variety ? random() * (variety / 15) : 0) }));
  return scored.sort((a, b) => b.s - a.s)[0].uci;
}
