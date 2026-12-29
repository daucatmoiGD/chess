// Move tree with variations, plus PGN import/export (chess.js validates every move).
import { Chess, DEFAULT_POSITION, validateFen } from '../../vendor/chess.js';

export const uciOf = (m) => m.from + m.to + (m.promotion || '');
export const uciToMove = (uci) => ({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });

export class GameTree {
  constructor(fen = DEFAULT_POSITION, headers = {}) {
    const check = validateFen(fen);
    if (!check.ok) throw new Error(`Invalid FEN: ${check.error}`);
    fen = new Chess(fen).fen();
    this.headers = headers;
    this.root = { fen, children: [], parent: null, ply: 0 };
    this.current = this.root;
  }
  get startFen() { return this.root.fen; }
  get isStandardStart() { return this.root.fen === DEFAULT_POSITION; }

  /** Replays the path so chess.js knows the history (needed for repetition draws). */
  chessAt(node = this.current) {
    const game = new Chess(this.root.fen);
    for (const n of this.path(node)) game.move(n.san);
    return game;
  }
  path(node = this.current) {
    const out = [];
    for (let n = node; n.parent; n = n.parent) out.unshift(n);
    return out;
  }
  mainline() {
    const out = [];
    for (let n = this.root.children[0]; n; n = n.children[0]) out.push(n);
    return out;
  }
  /** Adds (or follows) a move from `from`. Accepts SAN, UCI or {from,to,promotion}. Returns node or null. */
  add(move, from = this.current) {
    const game = new Chess(from.fen);
    let m;
    try {
      m = typeof move === 'string' && /^[a-h][1-8][a-h][1-8][qrbn]?$/.test(move)
        ? game.move(uciToMove(move)) : game.move(move);
    } catch { return null; }
    let node = from.children.find((c) => c.uci === uciOf(m));
    if (!node) {
      node = { fen: game.fen(), san: m.san, uci: uciOf(m), move: m, parent: from, children: [], ply: from.ply + 1 };
      from.children.push(node);
    }
    this.current = node;
    return node;
  }
  remove(node) {
    if (!node.parent) return;
    node.parent.children.splice(node.parent.children.indexOf(node), 1);
    this.current = node.parent;
  }
  promote(node) {
    for (let n = node; n.parent; n = n.parent) {
      const sib = n.parent.children;
      sib.splice(sib.indexOf(n), 1); sib.unshift(n);
    }
  }
  back() { if (this.current.parent) this.current = this.current.parent; return this.current; }
  forward() { if (this.current.children[0]) this.current = this.current.children[0]; return this.current; }
  toStart() { this.current = this.root; return this.current; }
  toEnd() { while (this.current.children[0]) this.current = this.current.children[0]; return this.current; }

  toPGN() {
    const headers = { Event: '?', Site: 'ChessMango', Date: '????.??.??', Round: '?', White: '?', Black: '?', Result: '*', ...this.headers };
    if (!this.isStandardStart) { headers.SetUp = '1'; headers.FEN = this.root.fen; }
    const head = Object.entries(headers).map(([k, v]) => `[${k} "${String(v).replace(/["\\]/g, '')}"]`).join('\n');
    const label = (node, force) => {
      const [, turn, , , , num] = node.parent.fen.split(' ');
      const prefix = turn === 'w' ? `${num}. ` : (force ? `${num}... ` : '');
      return prefix + node.san + (node.comment ? ` {${node.comment.replace(/[{}]/g, '')}}` : '');
    };
    const walk = (node, force) => {
      const out = [];
      let n = node;
      while (n.children.length) {
        const [main, ...alts] = n.children;
        out.push(label(main, force));
        for (const alt of alts) {
          const rest = walk(alt, false);
          out.push(`(${label(alt, true)}${rest ? ` ${rest}` : ''})`);
        }
        force = alts.length > 0 || !!main.comment;
        n = main;
      }
      return out.join(' ');
    };
    const moves = walk(this.root, true);
    return `${head}\n\n${moves} ${headers.Result}`.replace(/\n\n /, '\n\n') + '\n';
  }

  static fromPGN(text) {
    const src = String(text).replace(/\r/g, '').trim();
    if (!src) throw new Error('The PGN is empty.');
    const headers = {};
    let body = src.replace(/^\s*\[(\w+)\s+"((?:[^"\\]|\\.)*)"\]\s*$/gm, (_, k, v) => {
      if (k in headers) return '';
      headers[k] = v; return '';
    });
    // Only the first game of a multi-game file.
    body = body.replace(/;[^\n]*|^%[^\n]*/gm, ' ').trim();
    const tree = new GameTree(headers.FEN || DEFAULT_POSITION, headers);
    delete tree.headers.FEN; delete tree.headers.SetUp;
    const tokens = body.match(/\{[^}]*\}|\(|\)|1-0|0-1|1\/2-1\/2|\*|\$\d+|[^\s(){}]+/g) || [];
    const stack = [];
    let node = tree.root, count = 0;
    for (let tok of tokens) {
      if (tok === '(') { stack.push(node); node = node.parent || node; continue; }
      if (tok === ')') { node = stack.pop() || node; continue; }
      if (/^(1-0|0-1|1\/2-1\/2|\*)$/.test(tok)) { if (!stack.length) break; continue; }
      if (tok.startsWith('{')) { node.comment = tok.slice(1, -1).replace(/\[%[^\]]*\]/g, '').trim() || undefined; continue; }
      if (tok.startsWith('$')) continue;
      tok = tok.replace(/^\d+\.(\.\.)?/, '').replace(/[!?]+$/, '').replace(/^0-0-0/, 'O-O-O').replace(/^0-0/, 'O-O');
      if (!tok || /^\.+$/.test(tok)) continue;
      const next = tree.add(tok, node);
      if (!next) throw new Error(`Illegal or unreadable move "${tok}" after move ${Math.ceil(node.ply / 2)}.`);
      node = next; count++;
    }
    if (!count && !headers.FEN) throw new Error('No moves found in the PGN.');
    tree.current = tree.root;
    return tree;
  }
}

export function gameResult(game) {
  if (game.isCheckmate()) return { over: true, result: game.turn() === 'w' ? '0-1' : '1-0', reason: 'Checkmate' };
  if (game.isStalemate()) return { over: true, result: '1/2-1/2', reason: 'Stalemate' };
  if (game.isInsufficientMaterial()) return { over: true, result: '1/2-1/2', reason: 'Insufficient material' };
  if (game.isThreefoldRepetition()) return { over: true, result: '1/2-1/2', reason: 'Threefold repetition' };
  if (game.isDrawByFiftyMoves()) return { over: true, result: '1/2-1/2', reason: 'Fifty-move rule' };
  return { over: false };
}
