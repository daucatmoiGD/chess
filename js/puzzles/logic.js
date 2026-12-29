// Puzzle validation. solution = UCI moves alternating solver / reply.
import { Chess } from '../../vendor/chess.js';
import { uciToMove } from '../core/gametree.js';

export class PuzzleState {
  constructor(puzzle) { this.puzzle = puzzle; this.reset(); }
  reset() { this.game = new Chess(this.puzzle.fen); this.step = 0; this.done = false; this.failed = false; this.last = null; }
  get expected() { return this.puzzle.solution[this.step]; }
  /** Returns 'wrong' | 'correct' | 'solved'. A wrong move is not applied. */
  play(uci) {
    if (this.done) return 'wrong';
    const probe = new Chess(this.game.fen());
    let move;
    try { move = probe.move(uciToMove(uci)); } catch { return 'wrong'; }
    const isLast = this.step === this.puzzle.solution.length - 1;
    // Any move that mates on the final step is a correct solution.
    if (uci !== this.expected && !(isLast && probe.isCheckmate())) { this.failed = true; return 'wrong'; }
    this.game = probe; this.last = move; this.step++;
    if (isLast || probe.isCheckmate()) { this.done = true; return 'solved'; }
    return 'correct';
  }
  reply() {
    if (this.done || this.step >= this.puzzle.solution.length) return null;
    this.last = this.game.move(uciToMove(this.expected)); this.step++;
    return this.last;
  }
}
