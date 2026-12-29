// Board-based tactical pattern recognition. Every statement is checked against the real position.
import { Chess } from '../../vendor/chess.js';
import { uciToMove } from '../core/gametree.js';

export const VALUE = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 };
export const NAME = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };
const FILES = 'abcdefgh';
const other = (c) => (c === 'w' ? 'b' : 'w');
export const pieces = (game, color) => game.board().flat().filter((p) => p && (!color || p.color === color));

export function playUci(fen, uci) {
  const game = new Chess(fen);
  try { const move = game.move(uciToMove(uci)); return { game, move }; } catch { return null; }
}
/** Converts an engine PV to SAN, stopping at anything illegal. */
export function pvToSan(fen, pv, max = 8) {
  const game = new Chess(fen), out = [];
  for (const u of pv.slice(0, max)) {
    try { out.push(game.move(uciToMove(u)).san); } catch { break; }
  }
  return out;
}
export function numberedLine(fen, sans) {
  let [, turn, , , , num] = fen.split(' ');
  num = +num;
  return sans.map((san, i) => {
    const white = turn === 'w';
    const text = white ? `${num}. ${san}` : (i === 0 ? `${num}... ${san}` : san);
    if (!white) num++;
    turn = other(turn);
    return text;
  }).join(' ');
}

/** Static exchange evaluation: material the side to move can win by capturing on `square`. */
export function see(fen, square, depth = 0) {
  if (depth > 12) return 0;
  const game = new Chess(fen);
  const captures = game.moves({ verbose: true }).filter((m) => m.to === square && m.captured);
  if (!captures.length) return 0;
  captures.sort((a, b) => VALUE[a.piece] - VALUE[b.piece]);
  const m = captures[0];
  game.move(m);
  const promo = m.promotion ? VALUE[m.promotion] - 1 : 0;
  return Math.max(0, VALUE[m.captured] + promo - see(game.fen(), square, depth + 1));
}
/** Same position with the given side to move (null if that would be illegal). */
export function withTurn(fen, color) {
  const p = fen.split(' ');
  if (p[1] === color) return fen;
  if (new Chess(fen).inCheck()) return null;
  p[1] = color; p[3] = '-';
  return p.join(' ');
}
/** Pieces of `color` that the opponent can win material from. */
export function hangingPieces(fen, color) {
  const f = withTurn(fen, other(color));
  if (!f) return [];
  const game = new Chess(f);
  return pieces(game, color).filter((p) => p.type !== 'k')
    .map((p) => ({ ...p, gain: see(f, p.square) })).filter((p) => p.gain > 0)
    .sort((a, b) => b.gain - a.gain);
}

const DIRS = { b: [[1,1],[1,-1],[-1,1],[-1,-1]], r: [[1,0],[-1,0],[0,1],[0,-1]] };
DIRS.q = [...DIRS.b, ...DIRS.r];
function rayPieces(game, from, [df, dr]) {
  const found = [];
  let f = FILES.indexOf(from[0]) + df, r = +from[1] + dr;
  while (f >= 0 && f < 8 && r >= 1 && r <= 8 && found.length < 2) {
    const sq = FILES[f] + r, p = game.get(sq);
    if (p) found.push({ ...p, square: sq });
    f += df; r += dr;
  }
  return found;
}
/** Absolute/relative pins and skewers created by sliders of `color`. */
export function lineTactics(game, color) {
  const out = [];
  for (const s of pieces(game, color).filter((p) => DIRS[p.type])) {
    for (const d of DIRS[s.type]) {
      const [a, b] = rayPieces(game, s.square, d);
      if (!a || !b || a.color === color || b.color === color) continue;
      if (VALUE[b.type] > VALUE[a.type] && (b.type === 'k' || VALUE[b.type] > VALUE[s.type]) && a.type !== 'p') out.push({ kind: 'pin', slider: s, front: a, back: b });
      else if (VALUE[a.type] > VALUE[b.type] && b.type !== 'p' && (a.type === 'k' || VALUE[a.type] > VALUE[s.type])) out.push({ kind: 'skewer', slider: s, front: a, back: b });
    }
  }
  return out;
}

const attacks = (game, from, to, color) => game.attackers(to, color).includes(from);
const desc = (p) => `${NAME[p.type]} on ${p.square}`;

/**
 * Motifs created by playing `uci` in `fen`. `pv` (engine line starting with that move) enables
 * detection of multi-move ideas. Returns [{id, text}].
 */
export function detectMotifs(fen, uci, pv = [uci]) {
  const before = new Chess(fen);
  const played = playUci(fen, uci);
  if (!played) return [];
  const { game: after, move } = played;
  const us = move.color, them = other(us), out = [];
  const add = (id, text) => { if (!out.some((m) => m.id === id)) out.push({ id, text }); };
  if (after.isCheckmate()) { add('mate', 'It delivers checkmate.'); return out; }

  const mover = after.get(move.to);
  const moverSafe = see(after.fen(), move.to) === 0;
  const targets = pieces(after, them).filter((t) => attacks(after, move.to, t.square, us))
    .filter((t) => t.type === 'k' || VALUE[t.type] > VALUE[mover.type] || (t.type !== 'p' && !after.attackers(t.square, them).length));
  if (targets.length >= 2 && moverSafe) add('fork', `The ${NAME[mover.type]} on ${move.to} forks the ${targets.map(desc).join(' and the ')}.`);

  const oldLines = new Set(lineTactics(before, us).map((t) => `${t.front.square}${t.back.square}`));
  for (const t of lineTactics(after, us)) {
    if (oldLines.has(`${t.front.square}${t.back.square}`)) continue;
    if (see(after.fen(), t.slider.square) > 0) continue;
    if (t.kind === 'pin') add('pin', `It pins the ${desc(t.front)} against the ${desc(t.back)}.`);
    else add('skewer', `It skewers the ${desc(t.front)}; behind it stands the ${desc(t.back)}.`);
  }
  for (const s of pieces(after, us).filter((p) => DIRS[p.type] && p.square !== move.to)) {
    for (const t of pieces(after, them)) {
      if (before.attackers(t.square, us).includes(s.square) || !attacks(after, s.square, t.square, us)) continue;
      if (t.type === 'k') add('discovered', `It uncovers a discovered check from the ${desc(s)}.`);
      else if (VALUE[t.type] > VALUE[s.type] || (t.type !== 'p' && !after.attackers(t.square, them).length)) add('discovered', `It uncovers an attack by the ${desc(s)} on the ${desc(t)}.`);
    }
  }
  if (move.captured) {
    const passed = withTurn(after.fen(), us);
    for (const t of pieces(after, them).filter((p) => p.type !== 'k' && p.square !== move.to)) {
      if (!before.attackers(t.square, them).includes(move.to) || !passed) continue;
      if (see(passed, t.square) > 0 && see(withTurn(fen, us) || fen, t.square) === 0) add('removal', `It removes a defender of the ${desc(t)}, which can now be won.`);
    }
  }
  const offered = see(after.fen(), move.to);
  const worst = Math.max(offered, ...hangingPieces(after.fen(), us).map((p) => p.gain), 0);
  if (worst - (move.captured ? VALUE[move.captured] : 0) >= 2) add('sacrifice', 'It deliberately offers material for something more important.');

  // Deflection: the reply captures our piece with a defender, which abandons what our 3rd move then uses.
  if (pv.length >= 3) {
    const reply = playUci(after.fen(), pv[1]);
    if (reply && reply.move.to === move.to && reply.move.captured) {
      const third = playUci(reply.game.fen(), pv[2]);
      if (third && third.move.to !== move.to && after.attackers(third.move.to, them).includes(reply.move.from)
          && (third.move.captured || third.game.isCheckmate())) {
        add('deflection', `It lures the ${NAME[reply.move.piece]} away from guarding ${third.move.to}, so ${third.move.san} follows.`);
      }
    }
  }
  if (!out.length && move.captured && see(withTurn(fen, us) || fen, move.to) > 0) add('wins', `It wins material: the ${NAME[move.captured]} on ${move.to} was not adequately defended.`);
  return out;
}

/** Net material (pawn units) the first mover gains along a line, once captures settle. */
export function materialSwing(fen, pv, max = 8) {
  const game = new Chess(fen);
  const us = game.turn();
  const bal = () => pieces(game).reduce((s, p) => s + (p.type === 'k' ? 0 : VALUE[p.type]) * (p.color === us ? 1 : -1), 0);
  const start = bal();
  let last = start;
  for (let i = 0; i < pv.length; i++) {
    let m;
    try { m = game.move(uciToMove(pv[i])); } catch { break; }
    if (i < max || m.captured) last = bal();
    if (i >= max && !m.captured) break;
  }
  return last - start;
}
