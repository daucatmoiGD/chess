import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Chess } from '../vendor/chess.js';
import { GameTree, gameResult } from '../js/core/gametree.js';
import { parseInfo } from '../js/engine/uci.js';
import { classifyMove, formatScore, winPercent } from '../js/analysis/classify.js';
import { summarize, isSacrifice } from '../js/analysis/review.js';
import { detectMotifs, see, hangingPieces, numberedLine } from '../js/coach/tactics.js';
import { kingSafety, pawnStructure, describePosition } from '../js/coach/features.js';
import { explainMove } from '../js/coach/explain.js';
import { searchOpenings, identify, continuations, categoryOf } from '../js/openings/db.js';
import { PuzzleState } from '../js/puzzles/logic.js';
import { searchPlan, styleAllowed } from '../js/bot/levels.js';
import { chooseMove } from '../js/bot/style.js';
import { validateBackup } from '../js/storage/db.js';
import { validateRecord, statusFromEvaluation } from '../js/openings/store.js';

const json = (f) => JSON.parse(readFileSync(new URL(`../data/${f}`, import.meta.url)));
const ids = (fen, uci, pv) => detectMotifs(fen, uci, pv).map((m) => m.id);
const after = (pgn) => { const t = GameTree.fromPGN(pgn); t.toEnd(); return t; };

test('rules: castling, en passant, promotion', () => {
  const t = new GameTree('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1');
  assert.equal(t.add('O-O').san, 'O-O');
  assert.equal(t.add('O-O-O').san, 'O-O-O');
  assert.equal(after('1. e4 a6 2. e5 d5 3. exd6').current.san, 'exd6');
  assert.equal(new GameTree('8/P6k/8/8/8/8/7K/8 w - - 0 1').add('a7a8n').san, 'a8=N');
  assert.equal(new GameTree().add('e2e5'), null);
});
test('rules: mate, stalemate, material, repetition, fifty moves', () => {
  assert.equal(gameResult(after('1. f3 e5 2. g4 Qh4#').chessAt()).result, '0-1');
  assert.equal(gameResult(new Chess('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1')).reason, 'Stalemate');
  assert.equal(gameResult(new Chess('7k/8/6K1/8/8/8/8/8 b - - 0 1')).reason, 'Insufficient material');
  assert.equal(gameResult(after('1. Nf3 Nf6 2. Ng1 Ng8 3. Nf3 Nf6 4. Ng1 Ng8').chessAt()).reason, 'Threefold repetition');
  assert.equal(gameResult(new Chess('4k3/8/8/8/8/8/R7/4K3 w - - 100 80')).reason, 'Fifty-move rule');
});
test('PGN: variations, comments, FEN header, round trip, errors', () => {
  const t = GameTree.fromPGN('[White "A"]\n\n1. e4 {best by test} e5 (1... c5 2. Nf3 (2. c3 d5)) 2. Nf3 Nc6 1-0');
  assert.deepEqual(t.mainline().map((n) => n.san), ['e4', 'e5', 'Nf3', 'Nc6']);
  const again = GameTree.fromPGN(t.toPGN());
  assert.equal(again.toPGN(), t.toPGN());
  assert.match(t.toPGN(), /\(1\.\.\. c5 2\. Nf3 \(2\. c3 d5\)\)/);
  const f = GameTree.fromPGN('[SetUp "1"]\n[FEN "4k3/8/8/8/8/8/4P3/4K3 w - - 0 1"]\n\n1. e4 *');
  assert.match(f.toPGN(), /\[FEN /);
  assert.throws(() => GameTree.fromPGN('1. e4 e4'), /Illegal/);
  assert.throws(() => new GameTree('not a fen'), /Invalid FEN/);
});
test('UCI parsing and score formatting', () => {
  const i = parseInfo('info depth 12 seldepth 18 multipv 2 score cp -31 nodes 10 nps 5000 pv e2e4 e7e5');
  assert.deepEqual([i.depth, i.multipv, i.score, i.pv.length], [12, 2, -31, 2]);
  assert.equal(parseInfo('info depth 1 currmove e2e4'), null);
  assert.equal(formatScore({ type: 'mate', value: -3 }), '-M3');
  assert.ok(winPercent({ type: 'cp', value: 0 }) === 50);
});
test('classification', () => {
  const s = (value) => ({ type: 'cp', value });
  const base = { color: 'w', before: s(30), second: s(20), isBest: false, legalCount: 20 };
  assert.equal(classifyMove({ ...base, after: s(-600) }).kind, 'blunder');
  assert.equal(classifyMove({ ...base, after: s(-100) }).kind, 'mistake');
  assert.equal(classifyMove({ ...base, after: s(-40) }).kind, 'inaccuracy');
  assert.equal(classifyMove({ ...base, after: s(30), isBest: true }).kind, 'best');
  assert.equal(classifyMove({ ...base, after: s(300), before: s(300), second: s(0), isBest: true }).kind, 'great');
  assert.equal(classifyMove({ ...base, after: s(150), before: s(150), isBest: true, sacrifice: true }).kind, 'brilliant');
  // A big swing in our favour alone is never "brilliant".
  assert.notEqual(classifyMove({ ...base, after: s(900), isBest: true }).kind, 'brilliant');
  // Black's point of view.
  assert.equal(classifyMove({ ...base, color: 'b', before: s(0), after: s(700) }).kind, 'blunder');
  const sum = summarize([{ move: { color: 'w' }, cls: { kind: 'best', loss: 0 }, before: s(0), after: s(0), ply: 1 }]);
  assert.equal(sum.accuracy.w, 100);
});
test('tactics detection', () => {
  assert.equal(see('4k3/8/8/3p4/4P3/8/8/4K3 w - - 0 1', 'd5'), 1);
  assert.ok(ids('r3k3/8/8/3N4/8/8/8/4K3 w - - 0 1', 'd5c7').includes('fork'));
  assert.ok(ids('4k3/8/2n5/8/8/8/8/4KB2 w - - 0 1', 'f1b5').includes('pin'));
  assert.ok(ids('4q3/8/8/4k3/8/8/8/R5K1 w - - 0 1', 'a1e1').includes('skewer'));
  assert.ok(ids('4k3/8/8/8/8/8/4B3/4R1K1 w - - 0 1', 'e2b5').includes('discovered'));
  assert.ok(ids('6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1', 'a1a8').includes('mate'));
  assert.equal(hangingPieces('4k3/8/8/3q4/8/8/8/3RK3 w - - 0 1', 'b')[0].square, 'd5');
  assert.equal(isSacrifice(new Chess().fen(), { from: 'e2', to: 'e4', piece: 'p', color: 'w' }), false);
  assert.equal(numberedLine('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1', ['e5', 'Nf3']), '1... e5 2. Nf3');
});
test('positional features', () => {
  const g = new Chess();
  assert.equal(kingSafety(g, 'w').shield, 3);
  assert.equal(pawnStructure(g, 'w').islands, 1);
  assert.ok(describePosition(g.fen()).length >= 4);
});
test('coach explains a blunder with only real moves', () => {
  const fenBefore = after('1. e4 e5 2. Nf3 Nc6').current.fen;
  const move = new Chess(fenBefore).move('Ng5');
  const e = explainMove({ fenBefore, move, cls: { kind: 'blunder', loss: 30, after: 10 }, bestUci: 'f1b5', bestPv: ['f1b5', 'a7a6'],
    replyPv: ['d8g5'], before: { type: 'cp', value: 30 }, after: { type: 'cp', value: -350 } });
  assert.match(e.points.join(' '), /Qxg5/);
  assert.match(e.lines[0].text, /3\. Bb5 a6/);
});
test('openings: data is legal, search and identification work', () => {
  const list = json('openings.json');
  assert.ok(list.length > 3000);
  for (const [, , moves] of list) { const g = new Chess(); for (const m of moves.split(' ')) g.move(m); }
  const db = { all: list.map(([eco, name, moves, key]) => ({ eco, name, moves, key, category: categoryOf(moves) })) };
  db.byKey = new Map(db.all.map((o) => [o.key, o]));
  assert.ok(searchOpenings(db, 'C50').every((o) => o.eco === 'C50'));
  assert.ok(searchOpenings(db, '1. e4 c5').length > 100);
  assert.ok(searchOpenings(db, 'najdorf').length > 5);
  assert.equal(identify(db, after('1. e4 e5 2. Nf3 Nc6 3. Bb5').path().map((n) => n.fen)).name, 'Ruy Lopez');
  assert.equal(continuations(db, [])[0].san, 'e4');
  for (const [name, g] of Object.entries(json('openings-info.json'))) {
    assert.ok(list.some((o) => o[1].startsWith(name)), name);
    for (const t of g.traps) after(t.moves);
  }
});
test('puzzles: legal positions and solutions; validator', () => {
  const puzzles = json('puzzles.json');
  for (const p of puzzles) {
    const g = new Chess(p.fen);
    for (const u of p.solution) g.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
    if (p.category.startsWith('Mate')) { assert.ok(g.isCheckmate(), p.id); assert.equal(p.solution.length, 2 * Number(p.category.at(-1)) - 1, p.id); }
  }
  const s = new PuzzleState({ fen: '6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1', solution: ['a1a8'] });
  assert.equal(s.play('a1a2'), 'wrong');
  assert.equal(s.play('a1a8'), 'solved');
});
test('bot: real strength controls; styles never bypass an Elo limit', () => {
  assert.deepEqual(searchPlan({ level: 3, thinkTime: 500, depth: 12 }), { limitElo: 1600, depth: undefined, movetime: 500 });
  assert.equal(searchPlan({ level: 0, thinkTime: 500, depth: 12 }).depth, 1);
  assert.equal(styleAllowed({ level: 3, depth: 12 }), false);
  assert.equal(styleAllowed({ level: 7, depth: 12 }), true);
  const lines = [{ scoreType: 'cp', score: 20, pv: ['a2a3'] }, { scoreType: 'cp', score: -300, pv: ['g1f3'] }];
  assert.equal(chooseMove(new Chess().fen(), lines, 'a2a3', { style: 'aggressive', variety: 0 }), 'a2a3');
});
test('data validation', () => {
  assert.throws(() => validateBackup({}), /not a ChessMango/);
  assert.throws(() => validateBackup({ app: 'ChessMango', format: 1, stores: { games: [{}] } }), /damaged/);
  assert.throws(() => validateRecord({ name: 'x', variations: '1. e5' }));
  assert.equal(validateRecord({ name: 'x', variations: '1. e4 e5 *' }).mainLine.length, 2);
  assert.equal(statusFromEvaluation({ type: 'cp', value: -250 }, 'w'), 'experimental');
  assert.equal(statusFromEvaluation({ type: 'cp', value: -250 }, 'b'), 'verified');
});
test('classification: a first-choice move that collapses is not praised', () => {
  const s = (value) => ({ type: 'cp', value });
  const base = { color: 'w', before: s(200), second: s(-100), isBest: true, legalCount: 20 };
  assert.equal(classifyMove({ ...base, after: s(-500) }).kind, 'blunder');
  assert.equal(classifyMove({ ...base, isBest: false, before: s(1500), after: s(500) }).kind, 'mistake');
  assert.equal(classifyMove({ ...base, color: 'b', before: s(-200), second: s(100), after: s(500) }).kind, 'blunder');
  assert.equal(classifyMove({ ...base, isBest: false, before: s(100), after: { type: 'mate', value: -3 } }).kind, 'blunder');
});
