import { engine } from '../engine/engine.js';
import { Board, playSound } from '../board/board.js';
import { navButtons, arrowKeys } from '../board/widgets.js';
import { GameTree, gameResult, uciToMove } from '../core/gametree.js';
import { h, clear, toast, field, uid, add, fill } from '../core/util.js';
import { engineStatus, reportError } from '../core/engineui.js';
import { getSettings } from '../settings/settings.js';
import { dbAll, dbPut } from '../storage/db.js';
import { session } from '../core/session.js';
import { reviewGame, evaluatePosition } from '../analysis/review.js';
import { CLASSES, formatScore, toWhite } from '../analysis/classify.js';
import { describePosition, strategicPlans } from './features.js';
import { explainMove } from './explain.js';
import { detectMotifs, pvToSan, numberedLine } from './tactics.js';
import { loadOpenings, identify, guideFor } from '../openings/db.js';

export function mount(root) {
  const fail = reportError(toast);
  let alive = true, abort = null;
  let state = session.coach || null; // {tree, review, side, index, opening}
  const status = engineStatus();
  const board = new Board(h('div'), {});
  const panel = h('div', { class: 'side' });
  const output = h('div');
  root.append(h('div', { class: 'layout' }, h('div', { class: 'board-col' }, h('div', { class: 'board-row' }, board.wrap), navButtons(go, board)), panel));

  async function intro() {
    const games = (await dbAll('games').catch(() => [])).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 8);
    const area = h('textarea', { rows: 5, placeholder: 'Paste a PGN (a game) or a FEN (a single position)' });
    if (session.analysisTree?.mainline().length) area.value = session.analysisTree.toPGN();
    let side = 'w';
    const sideSel = h('select', { onchange: (e) => { side = e.target.value; } }, h('option', { value: 'w' }, 'White'), h('option', { value: 'b' }, 'Black'));
    fill(panel, h('div', { class: 'card' }, h('h2', {}, 'Coach'),
      h('p', {}, 'The coach reviews your moves with Stockfish, explains what went wrong, and turns your mistakes into exercises.'),
      area, field('I played as', sideSel),
      h('button', { class: 'btn primary', onclick: () => {
        const t = area.value.trim();
        try {
          if (/^([pnbrqkPNBRQK1-8]+\/){7}/.test(t)) explainPosition(new GameTree(t).root.fen);
          else study(GameTree.fromPGN(t), side);
        } catch (e) { toast(e.message, 'error'); }
      } }, 'Start lesson')),
    games.length ? h('div', { class: 'card' }, h('h3', {}, 'Recent games'), games.map((g) => h('button', { class: 'list-item', onclick: () => {
      try { study(GameTree.fromPGN(g.pgn), g.title.startsWith('ChessMango') ? 'b' : 'w'); } catch (e) { toast(e.message, 'error'); }
    } }, `${g.date.slice(0, 10)} · ${g.title}`))) : null, status.el, output);
  }

  async function study(tree, side) {
    if (!tree.mainline().length) return explainPosition(tree.root.fen);
    abort?.abort();
    const controller = (abort = new AbortController());
    controller.signal.addEventListener('abort', () => engine.stop());
    const progress = h('progress', { max: 1, value: 0 });
    fill(panel, h('div', { class: 'card' }, h('p', {}, 'Your coach is studying the game…'), progress,
      h('button', { class: 'btn', onclick: () => { controller.abort(); intro(); } }, 'Cancel')), status.el);
    try {
      const db = await loadOpenings().catch(() => null);
      const opening = db && tree.isStandardStart ? identify(db, tree.mainline().map((n) => n.fen)) : null;
      const review = await reviewGame(tree, { depth: getSettings().analysis.reviewDepth, signal: controller.signal, bookPlies: opening?.ply || 0,
        onProgress: (d, t) => { progress.value = d / t; } });
      if (!alive || controller.signal.aborted) return;
      state = session.coach = { tree, review, side, index: -1, opening, guide: opening && guideFor(db, opening.name) };
      board.flip(side);
      lesson();
    } catch (e) { fail(e); if (e.name !== 'AbortError' && alive) intro(); }
  }

  const mistakes = () => state.review.moves.filter((m) => m.move.color === state.side && ['inaccuracy', 'mistake', 'blunder'].includes(m.cls.kind));

  async function createExercises() {
    let n = 0;
    for (const m of mistakes()) {
      if (!m.bestUci || m.cls.loss < 10) continue;
      await dbPut('exercises', { id: `ex-${m.fenBefore}`, fen: m.fenBefore, solution: [m.bestUci], category: 'My mistakes',
        difficulty: m.cls.loss >= 25 ? 'Easy' : 'Medium', note: `In your game you played ${m.node.san}.`, created: new Date().toISOString() });
      n++;
    }
    toast(n ? `${n} exercise(s) added to Puzzles → My mistakes.` : 'No serious mistakes to turn into exercises.');
  }

  function show(i) {
    state.index = Math.max(-1, Math.min(state.review.moves.length - 1, i));
    lesson();
  }
  function go(where) {
    if (!state?.review) return;
    show({ start: -1, end: Infinity, back: state.index - 1, forward: state.index + 1 }[where]);
  }

  function overview() {
    const { review, side, opening, guide } = state;
    const bad = mistakes();
    const phase = (m) => (m.ply <= 20 ? 'opening' : m.ply <= 60 ? 'middlegame' : 'endgame');
    const tally = bad.reduce((o, m) => ((o[phase(m)] = (o[phase(m)] || 0) + m.cls.loss), o), {});
    const worst = Object.entries(tally).sort((a, b) => b[1] - a[1])[0]?.[0];
    const advice = [];
    if (worst) advice.push(`Most of your lost winning chances came in the ${worst}. Start your practice there.`);
    if (bad.some((m) => m.missed.length)) advice.push('You missed tactics: practise forks, pins and mates on the Puzzles page.');
    if (bad.filter((m) => m.cls.kind === 'blunder').length) advice.push('Before moving, run a blunder check: what can the opponent capture, check or threaten after your move?');
    if (!bad.length) advice.push('A very clean game. Raise the bot level for a tougher test.');
    return h('div', { class: 'card' }, h('h3', {}, 'Lesson overview'),
      h('p', {}, `Your accuracy: ${review.accuracy[side] ?? '–'}% · ${bad.length} move(s) to learn from.`),
      opening ? h('div', {}, h('p', {}, h('b', {}, `Opening: ${opening.eco} ${opening.name}`), ` — known theory up to move ${Math.ceil(opening.ply / 2)}.`),
        guide ? h('ul', {}, guide.ideas.map((t) => h('li', {}, t))) : null) : null,
      h('ul', {}, advice.map((t) => h('li', {}, t))),
      bad.map((m) => h('button', { class: 'list-item', onclick: () => show(m.ply - 1) },
        `${Math.ceil(m.ply / 2)}${m.move.color === 'w' ? '.' : '…'} ${m.node.san} — ${CLASSES[m.cls.kind].label}`)),
      h('button', { class: 'btn primary', onclick: () => createExercises().catch(fail) }, 'Create exercises from my mistakes'));
  }

  function lesson() {
    const { review, index } = state;
    const m = review.moves[index];
    const fen = m ? m.node.fen : state.tree.startFen;
    const arrows = m && m.cls.loss >= 5 && m.bestUci ? [{ ...uciToMove(m.bestUci), kind: 'best' }] : [];
    board.set(m && arrows.length ? m.fenBefore : fen, { lastMove: arrows.length ? null : m?.move, arrows, animate: false });
    let body;
    if (!m) body = overview();
    else {
      const ex = explainMove(m);
      body = h('div', { class: 'card' },
        h('h3', { class: `tag-${m.cls.kind}` }, `${Math.ceil(m.ply / 2)}${m.move.color === 'w' ? '.' : '…'} ${m.node.san} · ${CLASSES[m.cls.kind].label}`),
        arrows.length ? h('p', { class: 'muted small' }, 'Board shows the position before the move; the arrow is the better choice.') : null,
        h('p', {}, ex.summary), h('ul', {}, ex.points.map((p) => h('li', {}, p))),
        ex.lines.map((l) => h('p', { class: 'small' }, h('b', {}, `${l.label}: `), l.text)),
        ex.advice ? h('p', { class: 'advice' }, `💡 ${ex.advice}`) : null,
        h('h4', {}, `Strategic plans for ${m.node.fen.split(' ')[1] === 'w' ? 'White' : 'Black'} now`), h('ul', {}, strategicPlans(m.node.fen, m.node.fen.split(' ')[1]).map((p) => h('li', {}, p))),
        h('button', { class: 'btn', onclick: () => explainPosition(m.node.fen, true) }, 'Full position report'));
    }
    fill(panel, h('div', { class: 'row wrap' },
      h('button', { class: 'btn', onclick: () => show(-1) }, 'Overview'),
      h('button', { class: 'btn', onclick: () => go('back') }, '◀'), h('button', { class: 'btn', onclick: () => go('forward') }, '▶'),
      h('button', { class: 'btn', onclick: () => { const next = mistakes().find((x) => x.ply - 1 > state.index); next ? show(next.ply - 1) : toast('No more mistakes after this point.'); } }, 'Next mistake'),
      h('button', { class: 'btn', onclick: () => { state = session.coach = null; intro(); } }, 'New lesson')), body, status.el, output);
    clear(output);
  }

  async function explainPosition(fen, keep = false) {
    board.set(fen, { animate: false });
    const box = h('div', { class: 'card' }, h('h3', {}, 'Position report'), h('p', { class: 'muted' }, 'Asking Stockfish…'));
    if (keep) fill(output, box);
    else fill(panel, h('button', { class: 'btn', onclick: () => { state = session.coach = null; intro(); } }, '← Back'), box, status.el);
    try {
      const tree = new GameTree(fen);
      const pos = await evaluatePosition(tree.chessAt(), { depth: getSettings().analysis.reviewDepth, multipv: 3 });
      if (!alive) return;
      const end = gameResult(tree.chessAt());
      fill(box, h('h3', {}, 'Position report'));
      if (end.over) add(box, h('p', {}, `The game is over: ${end.reason}.`));
      else {
        const best = pos.lines[0];
        const motifs = detectMotifs(fen, best.pv[0], best.pv);
        board.set(fen, { arrows: [{ ...uciToMove(best.pv[0]), kind: 'best' }] });
        add(box, h('p', {}, `Evaluation ${formatScore(pos.score)} (positive favours White). Best: ${pvToSan(fen, [best.pv[0]])[0]}.`),
          motifs.length ? h('p', { class: 'advice' }, `Tactic available: ${motifs.map((x) => x.text).join(' ')}`) : null,
          h('h4', {}, 'Candidate variations'), h('ul', {}, pos.lines.map((l) => h('li', {}, `${formatScore(l.score)}  ${numberedLine(fen, pvToSan(fen, l.pv))}`))));
      }
      for (const s of describePosition(fen)) add(box, h('h4', {}, s.title), h('ul', {}, s.lines.map((t) => h('li', {}, t))));
    } catch (e) { fail(e); }
  }

  const offKeys = arrowKeys(go);
  if (state?.review) { board.flip(state.side); lesson(); } else intro();
  return () => { alive = false; abort?.abort(); engine.stop(); offKeys(); status.destroy(); board.destroy(); };
}
