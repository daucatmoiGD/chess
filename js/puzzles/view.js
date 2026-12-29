import { Board, playSound } from '../board/board.js';
import { h, clear, toast, select, fill } from '../core/util.js';
import { dbAll, dbPut, dbDelete } from '../storage/db.js';
import { uciToMove } from '../core/gametree.js';
import { reportError } from '../core/engineui.js';
import { pvToSan, numberedLine } from '../coach/tactics.js';
import { PuzzleState } from './logic.js';

export const CATEGORIES = ['Mate in 1', 'Mate in 2', 'Mate in 3', 'Fork', 'Pin', 'Skewer', 'Discovered Attack', 'Sacrifice', 'Deflection', 'Removal of Defender', 'My mistakes'];

export function mount(root) {
  const fail = reportError(toast);
  let alive = true, puzzles = [], progress = new Map(), state = null, timer = 0, hints = 0;
  let category = '', difficulty = '';
  const board = new Board(h('div'), { onMove: (m) => attempt(m.from + m.to + (m.promotion || '')), canMove: () => !!state && !state.done });
  const side = h('div', { class: 'side' });
  root.append(h('div', { class: 'layout' }, h('div', { class: 'board-col' }, h('div', { class: 'board-row' }, board.wrap)), side));
  const message = h('p', { class: 'status-line', 'aria-live': 'polite' });
  const info = h('div', { class: 'card' }), picker = h('div', { class: 'card' });
  side.append(info, picker);

  const list = () => puzzles.filter((p) => (!category || p.category === category) && (!difficulty || p.difficulty === difficulty));

  async function load() {
    const res = await fetch(new URL('../../data/puzzles.json', import.meta.url));
    if (!res.ok) throw new Error('Puzzles are not available offline yet.');
    puzzles = [...await res.json(), ...await dbAll('exercises').catch(() => [])];
    progress = new Map((await dbAll('puzzleProgress').catch(() => [])).map((p) => [p.id, p]));
    if (!alive) return;
    renderPicker(); next();
  }
  function renderPicker() {
    const solved = puzzles.filter((p) => progress.get(p.id)?.solved).length;
    fill(picker, h('h3', {}, 'Choose puzzles'),
      select([['', `All categories (${puzzles.length})`], ...CATEGORIES.map((c) => [c, `${c} (${puzzles.filter((p) => p.category === c).length})`])], category, (v) => { category = v; renderPicker(); next(); }),
      select([['', 'Any difficulty'], ['Easy', 'Easy'], ['Medium', 'Medium'], ['Hard', 'Hard']], difficulty, (v) => { difficulty = v; renderPicker(); next(); }),
      h('p', { class: 'muted small' }, `Solved ${solved} of ${puzzles.length}`), h('progress', { max: puzzles.length || 1, value: solved }),
      h('div', { class: 'dots' }, list().map((p, i) => h('button', { class: `dot ${progress.get(p.id)?.solved ? 'solved' : ''} ${state?.puzzle.id === p.id ? 'active' : ''}`, title: `${p.category} — ${p.difficulty}`, onclick: () => open(p) }, i + 1))));
  }
  function next() {
    const l = list();
    const at = l.findIndex((p) => p.id === state?.puzzle.id);
    const rest = [...l.slice(at + 1), ...l.slice(0, at + 1)];
    const p = rest.find((x) => !progress.get(x.id)?.solved) || rest[0];
    if (p) open(p);
    else { state = null; fill(info, h('p', {}, category === 'My mistakes' ? 'No exercises yet. Create them in the Coach.' : 'No puzzles match this filter.')); }
  }
  function open(p) {
    clearTimeout(timer);
    state = new PuzzleState(p); hints = 0;
    board.flip(state.game.turn());
    board.set(p.fen, { animate: false });
    render(`${state.game.turn() === 'w' ? 'White' : 'Black'} to move. Find the best move.`);
    renderPicker();
  }
  function render(text) {
    const p = state.puzzle;
    message.textContent = text;
    fill(info, h('h2', {}, p.category), h('p', { class: 'muted' }, `${p.difficulty}${p.note ? ` · ${p.note}` : ''}`), message,
      h('div', { class: 'row wrap' },
        h('button', { class: 'btn', onclick: hint, disabled: state.done }, 'Hint'),
        h('button', { class: 'btn', onclick: solution, disabled: state.done }, 'Show solution'),
        h('button', { class: 'btn', onclick: () => open(p) }, 'Reset'),
        h('button', { class: 'btn primary', onclick: next }, 'Next'),
        p.category === 'My mistakes' ? h('button', { class: 'btn danger', onclick: async () => { await dbDelete('exercises', p.id); puzzles = puzzles.filter((x) => x.id !== p.id); renderPicker(); next(); } }, 'Delete') : null));
  }
  async function record(solved) {
    const old = progress.get(state.puzzle.id) || { id: state.puzzle.id, attempts: 0, solved: false };
    const entry = { ...old, attempts: old.attempts + 1, solved: old.solved || solved, date: new Date().toISOString() };
    progress.set(entry.id, entry);
    await dbPut('puzzleProgress', entry).catch(fail);
  }
  function attempt(uci) {
    const result = state.play(uci);
    if (result === 'wrong') { playSound('bad'); render('Not the best move. Try again.'); board.set(state.game.fen(), { lastMove: state.last }); return; }
    board.set(state.game.fen(), { lastMove: state.last });
    if (result === 'solved') {
      playSound('good'); render(hints || state.failed ? 'Solved. ✓' : 'Solved first time! ✓');
      record(!state.revealed).then(renderPicker);
      return;
    }
    playSound('move'); render('Correct — keep going.');
    const current = state;
    timer = setTimeout(() => { if (!alive || current !== state) return; state.reply(); board.set(state.game.fen(), { lastMove: state.last }); }, 450);
  }
  function hint() {
    hints++;
    if (state.step % 2) return;
    const m = uciToMove(state.expected);
    const piece = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' }[state.game.get(m.from).type];
    if (hints === 1) { board.set(state.game.fen(), { lastMove: state.last, marks: { [m.from]: 'hint' } }); render(`Hint: move your ${piece} on ${m.from}.`); }
    else { board.set(state.game.fen(), { lastMove: state.last, arrows: [{ ...m, kind: 'best' }] }); render('Hint: follow the arrow.'); }
  }
  function solution() {
    clearTimeout(timer);
    if (state.step % 2) state.reply();
    const rest = state.puzzle.solution.slice(state.step);
    const text = numberedLine(state.game.fen(), pvToSan(state.game.fen(), rest));
    state.revealed = true; state.done = true;
    board.set(state.game.fen(), { lastMove: state.last });
    render(`Solution: ${text}`);
    record(false);
    const current = state;
    let i = 0;
    const step = () => {
      if (!alive || current !== state || i >= rest.length) return;
      const m = state.game.move(uciToMove(rest[i++]));
      board.set(state.game.fen(), { lastMove: m });
      timer = setTimeout(step, 700);
    };
    timer = setTimeout(step, 500);
  }

  load().catch((e) => { fail(e); info.textContent = e.message; });
  return () => { alive = false; clearTimeout(timer); board.destroy(); };
}
