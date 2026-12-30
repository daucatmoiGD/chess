import { engine } from '../engine/engine.js';
import { Board, playSound } from '../board/board.js';
import { moveList, navButtons, playerPlates, openingName } from '../board/widgets.js';
import { GameTree, gameResult } from '../core/gametree.js';
import { h, clear, toast, field, select, numberInput, confirmBox, uid, fill } from '../core/util.js';
import { engineStatus, reportError } from '../core/engineui.js';
import { getSettings, setSetting } from '../settings/settings.js';
import { dbPut } from '../storage/db.js';
import { session } from '../core/session.js';
import { LEVELS, STYLES, searchPlan, styleAllowed } from './levels.js';
import { chooseMove } from './style.js';

export function mount(root) {
  const fail = reportError(toast);
  let alive = true, ticket = 0;
  let game = session.botGame || null; // {tree, color, result, reason}
  const cfg = () => getSettings().bot;
  const status = engineStatus();
  const statusLine = h('div', { class: 'card status-line' });
  const setup = h('div', { class: 'card' });
  const actions = h('div', { class: 'row wrap' });
  const tree = () => game.tree;
  const moves = moveList(game?.tree || new GameTree(), () => {});
  const board = new Board(h('div'), { onMove: humanMove, canMove: (c) => !!game && !game.result && c === game.color && tree().current.fen.split(' ')[1] === c });
  root.append(h('div', { class: 'layout' }, h('div', { class: 'board-col' }, h('div', { class: 'board-row' }, board.wrap), navButtons(() => {}, board)),
    h('div', { class: 'side' }, statusLine, actions, status.el, moves.el, setup)));
  const plates = playerPlates(board.wrap);
  const opening = openingName(board.wrap);
  root.querySelectorAll('.nav-buttons button:not([aria-label="Flip board"])').forEach((b) => b.remove());

  function renderSetup() {
    const c = cfg(), set = (k, v) => { setSetting('bot', k, v); renderSetup(); };
    const styled = styleAllowed(c);
    fill(setup, h('h3', {}, 'Bot settings'),
      field('Your colour', select([['w', 'White'], ['b', 'Black'], ['r', 'Random']], c.color, (v) => set('color', v))),
      field('Difficulty', select([...LEVELS.map((l, i) => [String(i), `${l.name} — ${l.detail}`]), ['custom', 'Custom target Elo']], c.custom ? 'custom' : c.level,
        (v) => { if (v === 'custom') set('custom', true); else { setSetting('bot', 'custom', false); set('level', Number(v)); } })),
      c.custom ? field('Target Elo (UCI_Elo)', numberInput(c.elo, 1320, 3190, (v) => set('elo', v), 10)) : null,
      field('Thinking time (ms)', numberInput(c.thinkTime, 100, 30000, (v) => set('thinkTime', v), 100)),
      field('Search depth limit', numberInput(c.depth, 1, 30, (v) => set('depth', v)), 'Used by Maximum and custom Elo. 30 = no limit at Maximum.'),
      field('Playing style', Object.assign(select(Object.entries(STYLES), styled ? c.style : 'balanced', (v) => set('style', v)), { disabled: !styled }),
        styled ? 'Picks among near-best candidate moves (small strength cost).' : 'Available only when UCI_Elo is off (Beginner, Novice, Maximum).'),
      field('Variety (centipawns)', Object.assign(numberInput(c.variety, 0, 80, (v) => set('variety', v), 5), { disabled: !styled }), '0 = always the preferred move.'),
      h('p', { class: 'muted small' }, 'Elo values are Stockfish’s own UCI_Elo scale; they have not been calibrated against human ratings on your device.'),
      h('button', { class: 'btn primary', onclick: start }, game ? 'New game with these settings' : 'Start game'));
  }

  function start() {
    ticket++; engine.stop();
    const c = cfg().color === 'r' ? (Math.random() < 0.5 ? 'w' : 'b') : cfg().color;
    game = { tree: new GameTree(), color: c, result: null, reason: null, config: structuredClone(cfg()), fresh: true };
    session.botGame = game;
    board.flip(c);
    moves.setTree(game.tree);
    refresh();
    if (c === 'b') botMove();
  }

  function refresh() {
    if (!alive) return;
    const node = game?.tree.current;
    board.set(node ? node.fen : new GameTree().root.fen, { lastMove: node?.move });
    if (game) moves.render();
    opening.set(game?.tree);
    const shownConfig = game?.config || cfg();
    plates.set(board.orientation, game?.color, 'ChessMango Bot', shownConfig.custom ? `Elo ${shownConfig.elo}` : LEVELS[shownConfig.level].name,
      game && !game.result ? node.fen.split(' ')[1] : null);
    const thinking = game && !game.result && node.fen.split(' ')[1] !== game.color;
    statusLine.textContent = !game ? 'Choose your settings and press Start.'
      : game.result ? `Game over: ${game.reason} (${game.result})`
      : thinking ? 'The bot is thinking…' : 'Your move.';
    clear(actions);
    if (!game) return;
    actions.append(
      h('button', { class: 'btn', onclick: undo, disabled: !game.tree.path().some((n) => n.move.color === game.color) }, 'Undo'),
      h('button', { class: 'btn', onclick: async () => { if (await confirmBox('Restart', 'Abandon this game and start again?', 'Restart')) start(); } }, 'Restart'),
      game.result ? h('button', { class: 'btn primary', onclick: analyze }, 'Analyze game')
        : h('button', { class: 'btn danger', onclick: resign }, 'Resign'),
      thinking && engine.status !== 'searching' ? h('button', { class: 'btn', onclick: botMove }, 'Retry bot move') : null);
  }

  function analyze() {
    const t = GameTree.fromPGN(game.tree.toPGN());
    session.analysisTree = t; session.analysisReview = null;
    location.hash = '#analysis';
  }

  async function finish(result, reason) {
    game.result = result; game.reason = reason;
    const you = game.color === 'w' ? 'White' : 'Black';
    Object.assign(game.tree.headers, { Event: 'ChessMango bot game', Date: new Date().toISOString().slice(0, 10).replace(/-/g, '.'),
      White: you === 'White' ? 'You' : 'ChessMango Bot', Black: you === 'Black' ? 'You' : 'ChessMango Bot', Result: result });
    refresh();
    if (game.tree.path().length) {
      await dbPut('games', { id: game.id ||= uid(), date: new Date().toISOString(), title: `${game.tree.headers.White} – ${game.tree.headers.Black}`, pgn: game.tree.toPGN(), source: 'bot' }).catch(fail);
    }
  }
  function checkEnd() {
    const end = gameResult(game.tree.chessAt());
    if (end.over) { finish(end.result, end.reason); playSound('check'); }
    return end.over;
  }

  function humanMove(m) {
    if (!game || game.result) return;
    const n = game.tree.add(m);
    if (!n) return;
    playSound(n.move.captured ? 'capture' : 'move');
    refresh();
    if (!checkEnd()) botMove();
  }

  async function botMove() {
    const my = ++ticket, g = game, node = g.tree.current;
    const c = { ...cfg(), color: g.config.color };
    const plan = searchPlan(c), styled = styleAllowed(c) && (c.style !== 'balanced' || c.variety > 0);
    const started = performance.now();
    try {
      const res = await engine.search({ fen: g.tree.startFen, moves: g.tree.path().map((n) => n.uci), ...plan,
        multipv: styled ? 4 : 1, newGame: g.fresh });
      g.fresh = false;
      if (!alive || my !== ticket || res.aborted || g !== game || g.tree.current !== node || g.result) return;
      const uci = styled ? chooseMove(node.fen, res.lines, res.bestmove, c) : res.bestmove;
      await new Promise((r) => setTimeout(r, Math.max(0, 350 - (performance.now() - started))));
      if (!alive || my !== ticket || g.tree.current !== node || g.result) return;
      const n = g.tree.add(uci);
      if (!n) throw new Error('The engine returned an illegal move.');
      playSound(n.move.captured ? 'capture' : 'move');
      refresh(); checkEnd();
    } catch (e) { fail(e); refresh(); }
  }

  function undo() {
    ticket++; engine.stop();
    const t = game.tree;
    do { t.remove(t.current); } while (t.current.parent && t.current.fen.split(' ')[1] !== game.color);
    game.result = game.reason = null; delete t.headers.Result;
    refresh();
    if (t.current.fen.split(' ')[1] !== game.color) botMove();
  }
  async function resign() {
    if (!await confirmBox('Resign', 'Resign this game?', 'Resign')) return;
    ticket++; engine.stop();
    finish(game.color === 'w' ? '0-1' : '1-0', 'You resigned');
  }

  renderSetup();
  if (game) board.flip(game.color);
  refresh();
  if (game && !game.result && game.tree.current.fen.split(' ')[1] !== game.color) botMove();
  return () => { alive = false; ticket++; engine.stop(); status.destroy(); board.destroy(); };
}
