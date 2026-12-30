// Full-game review with Stockfish. Used by Analysis and by the Coach.
import { Chess } from '../../vendor/chess.js';
import { engine } from '../engine/engine.js';
import { classifyMove, moveAccuracy, toWhite, winPercent } from './classify.js';
import { detectMotifs, hangingPieces, playUci, see, VALUE } from '../coach/tactics.js';
import { gameResult } from '../core/gametree.js';

/** Engine verdict on one position, in White's point of view. Terminal positions need no search. */
export async function evaluatePosition(game, params) {
  const fen = game.fen();
  const end = gameResult(game);
  if (end.over) {
    const value = end.result === '1-0' ? 0 : -0;
    return { fen, lines: [], score: end.reason === 'Checkmate' ? { type: 'mate', value } : { type: 'cp', value: 0 } };
  }
  const res = await engine.search({ fen, ...params });
  if (res.aborted) throw new DOMException('Analysis stopped', 'AbortError');
  if (!res.lines.length) throw new Error('The engine returned no evaluation.');
  const lines = res.lines.map((l) => ({ pv: l.pv, depth: l.depth, score: toWhite(l, fen) }));
  return { fen, lines, score: lines[0].score };
}

export function isSacrifice(fenBefore, move) {
  const played = playUci(fenBefore, move.from + move.to + (move.promotion || ''));
  if (!played || move.piece === 'k') return false;
  const loss = Math.max(0, ...hangingPieces(played.game.fen(), move.color).filter((p) => p.type !== 'p').map((p) => p.gain));
  return loss - (move.captured ? VALUE[move.captured] : 0) >= 2;
}

/**
 * nodes: mainline nodes of a GameTree. Returns {moves, accuracy, counts, critical, positions}.
 * signal: AbortSignal; onProgress(done, total)
 */
export async function reviewGame(tree, { depth, movetime, signal, onProgress, bookPlies = 0 }) {
  const nodes = tree.mainline();
  if (!nodes.length) throw new Error('Play or import some moves first.');
  const game = new Chess(tree.startFen);
  const positions = [];
  const params = { multipv: 2, ...(movetime ? { movetime } : { depth }) };
  const evalOne = async () => {
    if (signal?.aborted) throw new DOMException('Analysis stopped', 'AbortError');
    positions.push(await evaluatePosition(game, params));
    onProgress?.(positions.length, nodes.length + 1);
  };
  await evalOne();
  for (const n of nodes) { game.move(n.san); await evalOne(); }

  const moves = [];
  for (let i = 0; i < nodes.length; i++) {
    if (signal?.aborted) throw new DOMException('Analysis stopped', 'AbortError');
    positions[i] = await confirmEvaluation(nodes[i], positions[i], positions[i + 1], params);
    moves.push(reviewMove(nodes[i], positions[i], positions[i + 1], i ? nodes[i - 1].move : null, i + 1, bookPlies));
  }
  return { moves, positions, ...summarize(moves) };
}

const moverWin = (score, color) => (color === 'w' ? winPercent(score) : 100 - winPercent(score));

/**
 * A shallow search can put a losing move first, and only the position after it reveals the problem.
 * When that happens, search the earlier position again (deeper, then without the played move).
 */
export async function confirmEvaluation(node, pos, next, params) {
  const color = node.move.color;
  const collapsed = (p) => p.lines[0]?.pv[0] === node.uci && moverWin(p.score, color) - moverWin(next.score, color) >= 5;
  if (!collapsed(pos)) return pos;
  const deeper = { ...params, multipv: 2, ...(params.depth ? { depth: params.depth + 4 } : {}), ...(params.movetime ? { movetime: params.movetime * 2 } : {}) };
  const game = new Chess(pos.fen);
  const again = await evaluatePosition(game, deeper);
  if (!collapsed(again)) return again;
  const others = game.moves({ verbose: true }).map((m) => m.from + m.to + (m.promotion || '')).filter((u) => u !== node.uci);
  if (!others.length) return again;
  const alt = await evaluatePosition(game, { ...deeper, searchmoves: others });
  // If everything else is just as bad, the played move really was fine.
  return moverWin(alt.score, color) - moverWin(next.score, color) >= 5 ? alt : again;
}

/** Judges one move from the engine's verdict before (pos) and after (next) it. */
export function reviewMove(node, pos, next, prev, ply, bookPlies = 0) {
  const move = node.move, fenBefore = pos.fen;
  const bestPv = pos.lines[0]?.pv || [], bestUci = bestPv[0];
  const isBest = node.uci === bestUci;
  const cls = classifyMove({ color: move.color, before: pos.score, after: next.score,
    second: pos.lines[1]?.score || null, isBest, legalCount: new Chess(fenBefore).moves().length,
    sacrifice: isSacrifice(fenBefore, move), recapture: !!(prev?.captured && prev.to === move.to),
    freeCapture: !!move.captured && see(fenBefore, move.to) >= 2, book: ply <= bookPlies });
  const missed = !isBest && bestUci && cls.loss >= 5 ? detectMotifs(fenBefore, bestUci, bestPv) : [];
  return { ply, node, move, fenBefore, cls, bestUci, bestPv, missed,
    replyPv: next.lines[0]?.pv || [], before: pos.score, after: next.score };
}

export function summarize(moves) {
  const accuracy = {}, counts = { w: {}, b: {} };
  for (const c of ['w', 'b']) {
    const mine = moves.filter((m) => m.move.color === c);
    if (!mine.length) { accuracy[c] = null; continue; }
    const acc = mine.map((m) => moveAccuracy(m.cls.loss));
    const mean = acc.reduce((a, b) => a + b, 0) / acc.length;
    const harmonic = acc.length / acc.reduce((a, b) => a + 1 / Math.max(b, 10), 0);
    accuracy[c] = Math.round(((mean + harmonic) / 2) * 10) / 10;
    mine.forEach((m) => { counts[c][m.cls.kind] = (counts[c][m.cls.kind] || 0) + 1; });
  }
  const critical = moves.map((m) => ({ ...m, swing: Math.abs(winPercent(m.after) - winPercent(m.before)) }))
    .filter((m) => m.swing >= 12 || m.cls.kind === 'brilliant' || m.cls.kind === 'great')
    .sort((a, b) => b.swing - a.swing).slice(0, 6).sort((a, b) => a.ply - b.ply);
  return { accuracy, counts, critical };
}
