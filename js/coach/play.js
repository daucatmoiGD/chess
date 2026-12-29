// Play against the bot while the coach analyses and comments on every move.
import { engine } from '../engine/engine.js';
import { Board, playSound } from '../board/board.js';
import { evalBar, moveList } from '../board/widgets.js';
import { GameTree, gameResult, uciToMove } from '../core/gametree.js';
import { h, clear, fill, toast, field, select, toggle, confirmBox, uid } from '../core/util.js';
import { engineStatus, reportError } from '../core/engineui.js';
import { getSettings, setSetting } from '../settings/settings.js';
import { dbPut } from '../storage/db.js';
import { session } from '../core/session.js';
import { LEVELS, searchPlan } from '../bot/levels.js';
import { evaluatePosition, reviewMove, summarize } from '../analysis/review.js';
import { CLASSES, formatScore } from '../analysis/classify.js';
import { loadOpenings, identify } from '../openings/db.js';
import { explainMove } from './explain.js';
import { describePosition } from './features.js';
import { opener, isBad, opponentComment, spoken, sanOf, pieceAt, keyPoints } from './comment.js';

export function mount(root) {
  const fail = reportError(toast);
  const cfg = () => getSettings().coach;
  let alive = true, ticket = 0, openings = null, hints = 0, viewing = null, busy = false;
  let g = session.coachPlay || null;

  const status = engineStatus();
  const bar = evalBar();
  const bubble = h('div', { class: 'card coach-bubble', 'aria-live': 'polite' });
  const actions = h('div', { class: 'row wrap' });
  const report = h('div');
  const setup = h('div', { class: 'card' });
  const moves = moveList(g?.tree || new GameTree(), (n) => { viewing = n === g.tree.current ? null : n; render(); });
  const board = new Board(h('div'), { onMove: humanMove,
    canMove: (c) => !!g && !g.result && !busy && !g.pending && !viewing && c === g.color && g.tree.current.fen.split(' ')[1] === c });
  const modeSwitch = h('div', { class: 'row', role: 'group', 'aria-label': 'Explanation mode' });
  const renderModes = () => fill(modeSwitch, [['simple', 'Simple Explanation'], ['detailed', 'Detailed Explanation']].map(([id, label]) =>
    h('button', { class: `btn small ${cfg().detail === id ? 'primary' : ''}`, 'aria-pressed': String(cfg().detail === id),
      onclick: () => { setSetting('coach', 'detail', id); globalThis.speechSynthesis?.cancel(); render(); } }, label)));
  root.append(h('div', { class: 'layout' }, h('div', { class: 'board-col' }, h('div', { class: 'board-row' }, bar.el, board.wrap)),
    h('div', { class: 'side' }, modeSwitch, bubble, actions, moves.el, status.el, report, setup)));

  const analyseParams = () => ({ multipv: 2, depth: getSettings().analysis.reviewDepth, movetime: 5000 });
  const analyse = (node) => evaluatePosition(g.tree.chessAt(node), analyseParams());
  const yourTurn = () => g.tree.current.fen.split(' ')[1] === g.color;

  const simple = () => cfg().detail === 'simple';
  /** What is shown (and read aloud) for the chosen explanation mode. Only move comments are shortened. */
  function shown(c) {
    if (!c || !simple() || !c.move) return c;
    return { title: c.title, kind: c.kind, move: true, points: keyPoints(c.points),
      reply: c.reply && { title: c.reply.title, points: keyPoints(c.reply.points, 1) } };
  }

  function say(title, points = [], { kind, lines = [], advice, move } = {}) {
    const repeat = g.say?.title === title;
    g.say = { title, points, kind, lines, advice, move };
    if (!repeat && cfg().speak && globalThis.speechSynthesis) {
      speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(spoken([title, ...shown(g.say).points.slice(0, 3)].join(' ')));
      u.lang = 'en-US';
      speechSynthesis.speak(u);
    }
  }

  function speakReply(c) {
    if (cfg().speak && globalThis.speechSynthesis) speechSynthesis.speak(Object.assign(new SpeechSynthesisUtterance(spoken([c.title, ...(simple() ? keyPoints(c.points, 1) : c.points)].join(' '))), { lang: 'en-US' }));
  }

  function render() {
    if (!alive) return;
    renderModes();
    const node = viewing || g?.tree.current;
    const entry = node && g.entries.get(node);
    board.set(node ? node.fen : new GameTree().root.fen, { lastMove: node?.move, marks: entry ? { [node.move.to]: entry.cls.kind } : {},
      arrows: [] });
    bar.el.hidden = !cfg().evalBar;
    bar.set(entry ? entry.after : g?.score || null, board.orientation === 'b');
    if (g) moves.render();

    const content = shown(viewing && entry ? comment(entry) : g?.say);
    fill(bubble, h('div', { class: 'coach-head' }, h('img', { src: 'icons/icon.svg', alt: '', width: 40, height: 40 }), h('b', {}, 'Coach Mango')));
    if (!content) bubble.append(h('p', {}, 'Play a game with me. After every move I will tell you what I think of it. Choose your colour and level, then press Start.'));
    else {
      fill(bubble, bubble.firstChild,
        h('p', { class: `coach-title ${content.kind ? `tag-${content.kind}` : ''}` }, content.title),
        content.points.length ? h('ul', {}, content.points.map((p) => h('li', {}, p))) : null,
        content.reply ? [h('p', { class: 'coach-title' }, content.reply.title), h('ul', {}, content.reply.points.map((p) => h('li', {}, p)))] : null,
        content.lines?.length ? h('details', {}, h('summary', {}, 'Show variations'), content.lines.map((l) => h('p', { class: 'small' }, h('b', {}, `${l.label}: `), l.text))) : null,
        content.advice ? h('p', { class: 'advice' }, `💡 ${content.advice}`) : null);
    }
    renderActions();
  }

  function renderActions() {
    clear(actions);
    if (!g) return;
    const add = (label, fn, cls = '', disabled = false) => actions.append(h('button', { class: `btn ${cls}`, onclick: fn, disabled }, label));
    if (viewing) return add('Back to the game', () => { viewing = null; render(); }, 'primary');
    if (g.result) {
      add('Full game review', () => { session.analysisTree = GameTree.fromPGN(g.tree.toPGN()); session.analysisReview = null; session.coach = null; location.hash = '#coach/review'; }, 'primary');
      add('New game', () => { g = session.coachPlay = null; bar.set(null); setup.hidden = false; render(); renderSetup(); });
      return;
    }
    if (g.pending) {
      add('Try again', () => takeBack(), 'primary');
      add('Show the best move', showBest);
      add('Continue', () => { g.pending = false; botMove(); });
      return;
    }
    add('Hint', () => hint().catch(fail), '', busy || !yourTurn());
    add('Undo', () => takeBack(), '', busy || !g.tree.path().some((n) => n.move.color === g.color));
    add('Position report', positionReport);
    add('Resign', async () => { if (await confirmBox('Resign', 'Resign this game?', 'Resign')) finish(g.color === 'w' ? '0-1' : '1-0', 'You resigned'); }, 'danger');
    if (!busy && g.failed) add('Retry', () => { g.failed = false; resume(); }, 'primary');
  }

  function renderSetup() {
    const c = cfg(), set = (k, v) => setSetting('coach', k, v);
    fill(setup, h('details', { open: !g }, h('summary', {}, 'Coach game settings'),
      field('Your colour', select([['w', 'White'], ['b', 'Black'], ['r', 'Random']], c.color, (v) => set('color', v))),
      field('Opponent level', select(LEVELS.map((l, i) => [String(i), `${l.name} — ${l.detail}`]), c.level, (v) => set('level', Number(v)))),
      toggle('Read comments aloud', c.speak, (v) => { set('speak', v); if (!v) globalThis.speechSynthesis?.cancel(); }),
      toggle('Pause after my mistakes so I can retry', c.pauseOnMistake, (v) => set('pauseOnMistake', v)),
      toggle('Show evaluation bar', c.evalBar, (v) => { set('evalBar', v); render(); }),
      h('button', { class: 'btn primary', onclick: () => start().catch(fail) }, g ? 'Start a new game' : 'Start game')));
  }

  async function start() {
    if (g && !g.result && g.tree.path().length && !await confirmBox('New game', 'Abandon the current game?', 'New game')) return;
    ticket++; engine.stop();
    const color = cfg().color === 'r' ? (Math.random() < 0.5 ? 'w' : 'b') : cfg().color;
    g = session.coachPlay = { tree: new GameTree(), color, level: cfg().level, entries: new Map(), pre: null, score: null, result: null, pending: false, fresh: true, id: uid() };
    viewing = null; clear(report);
    board.flip(color); moves.setTree(g.tree);
    say(color === 'w' ? 'You have White. Make your first move!' : 'You have Black. I will start.');
    renderSetup(); render();
    resume();
  }

  /** Continues from the current position, whoever is to move. */
  function resume() {
    if (!g || g.result || g.pending) return;
    if (yourTurn()) prepare().catch(onError);
    else botMove();
  }
  function onError(e) {
    if (e.name === 'AbortError' || !alive) return;
    busy = false; g.failed = true; fail(e); render();
  }

  // Analyse the position while the player is thinking, so the comment comes quickly.
  async function prepare() {
    const node = g.tree.current, my = ticket;
    if (g.pre?.node !== node) g.pre = { node, promise: analyse(node) };
    const pre = g.pre;
    try {
      const pos = await pre.promise;
      if (my === ticket && alive) { g.score = pos.score; if (!viewing && !busy) bar.set(pos.score, board.orientation === 'b'); }
      return pos;
    } catch (e) { if (g.pre === pre) g.pre = null; throw e; }
  }

  const comment = (entry) => {
    if (entry.byBot) return entry.byBot;
    const ex = explainMove(entry);
    const change = `Evaluation ${formatScore(entry.before)} → ${formatScore(entry.after)}.`;
    return { move: true, title: `${entry.node.san}: ${opener(entry.cls.kind)}`, points: [...ex.points, change], kind: entry.cls.kind, lines: ex.lines, advice: ex.advice };
  };

  async function humanMove(m) {
    if (!g || g.result || busy || viewing) return;
    const before = g.tree.current, my = ticket;
    const ready = g.pre?.node === before ? g.pre.promise : null;
    const prev = before.move;
    const node = g.tree.add(m, before);
    if (!node) return;
    busy = true; hints = 0; clear(report);
    playSound(node.move.captured ? 'capture' : 'move');
    say('Let me look at that…'); render();
    try {
      const pos = await (ready || analyse(before));
      const next = await analyse(node);
      if (my !== ticket || !alive) return;
      const ply = g.tree.path(node).length;
      const book = openings ? identify(openings, g.tree.path(node).map((n) => n.fen))?.ply || 0 : 0;
      const entry = reviewMove(node, pos, next, prev, ply, book);
      g.entries.set(node, entry);
      node.tag = entry.cls.kind; node.glyph = CLASSES[entry.cls.kind].glyph;
      g.score = next.score;
      const c = comment(entry);
      say(c.title, c.points, c);
      playSound(isBad(entry.cls.kind) ? 'bad' : 'good');
      busy = false;
      if (checkEnd()) return;
      if (cfg().pauseOnMistake && isBad(entry.cls.kind)) { g.pending = true; render(); return; }
      render();
      await new Promise((r) => setTimeout(r, 900));
      if (my === ticket && alive) botMove();
    } catch (e) { onError(e); }
  }

  async function botMove() {
    if (busy || !g || g.result) return;
    const my = ticket, node = g.tree.current;
    busy = true; renderActions();
    const yours = g.entries.has(node) ? g.say : null; // keep the verdict on your move visible
    try {
      const res = await engine.search({ fen: g.tree.startFen, moves: g.tree.path().map((n) => n.uci),
        ...searchPlan({ level: g.level, custom: false, thinkTime: 800, depth: 30 }), newGame: g.fresh });
      if (my !== ticket || !alive || res.aborted) return;
      g.fresh = false;
      const reply = g.tree.add(res.bestmove, node);
      if (!reply) throw new Error('The engine returned an illegal move.');
      playSound(reply.move.captured ? 'capture' : 'move');
      render();
      if (checkEnd()) { busy = false; return; }
      g.pre = { node: reply, promise: analyse(reply) };
      const pos = await g.pre.promise;
      if (my !== ticket || !alive) return;
      g.score = pos.score;
      const c = opponentComment(node.fen, res.bestmove, pos);
      if (!yours) say(c.title, c.points, { move: true });
      else { say(yours.title, yours.points, { ...yours }); g.say.reply = c; speakReply(c); }
      busy = false; render();
    } catch (e) { onError(e); }
  }

  function checkEnd() {
    const end = gameResult(g.tree.chessAt());
    if (!end.over) return false;
    finish(end.result, end.reason);
    return true;
  }
  function finish(result, reason) {
    ticket++; engine.stop(); busy = false; g.pending = false;
    g.result = result;
    const mine = g.tree.mainline().map((n) => g.entries.get(n)).filter(Boolean);
    const acc = mine.length ? summarize(mine).accuracy[g.color] : null;
    const won = (result === '1-0' && g.color === 'w') || (result === '0-1' && g.color === 'b');
    const bad = mine.filter((e) => isBad(e.cls.kind)).length;
    say(`${reason} (${result}). ${won ? 'Well played!' : result === '1/2-1/2' ? 'A draw — a solid fight.' : 'Good game — let us learn from it.'}`,
      [acc === null ? 'No moves to score.' : `Your accuracy was ${acc}%.`, bad ? `${bad} move(s) worth studying. Open the full game review.` : 'No serious mistakes. Try a higher level next time.']);
    Object.assign(g.tree.headers, { Event: 'ChessMango coach game', White: g.color === 'w' ? 'You' : 'Coach Mango', Black: g.color === 'b' ? 'You' : 'Coach Mango', Result: result });
    if (g.tree.path().length) dbPut('games', { id: g.id, date: new Date().toISOString(), title: `${g.tree.headers.White} – ${g.tree.headers.Black}`, pgn: g.tree.toPGN(), source: 'coach' }).catch(fail);
    render();
  }

  function takeBack(message = 'Take your time and try again.') {
    ticket++; engine.stop(); busy = false; g.pending = false; g.failed = false;
    const t = g.tree;
    do { g.entries.delete(t.current); t.remove(t.current); } while (t.current.parent && t.current.fen.split(' ')[1] !== g.color);
    g.pre = null; viewing = null; hints = 0; clear(report);
    say(message);
    render(); resume();
  }

  function showBest() {
    const node = g.tree.current, entry = g.entries.get(node);
    board.set(entry.fenBefore, { arrows: [{ ...uciToMove(entry.bestUci), kind: 'best' }], animate: false });
    g.say = { ...g.say, points: [`The best move was ${sanOf(entry.fenBefore, entry.bestUci)} (green arrow).`, ...g.say.points.filter((p) => !p.startsWith('The best move was'))] };
    fill(bubble, bubble.firstChild, h('p', { class: `coach-title tag-${entry.cls.kind}` }, g.say.title), h('ul', {}, shown(g.say).points.map((p) => h('li', {}, p))));
  }

  async function hint() {
    const node = g.tree.current, pos = await prepare();
    if (g.tree.current !== node || busy || !pos?.lines.length) return;
    const uci = pos.lines[0].pv[0], m = uciToMove(uci);
    hints++;
    const text = hints === 1 ? `Look at your ${pieceAt(node.fen, m.from)} on ${m.from}.` : `I would play ${sanOf(node.fen, uci)}.`;
    say('Hint', [text]); render();
    board.set(node.fen, { lastMove: node.move, marks: { [m.from]: 'hint' }, arrows: hints > 1 ? [{ ...m, kind: 'best' }] : [] });
  }

  function positionReport() {
    fill(report, h('div', { class: 'card' }, describePosition(g.tree.current.fen).map((s) => [h('h4', {}, s.title), h('ul', {}, s.lines.map((t) => h('li', {}, t)))]),
      h('button', { class: 'btn small', onclick: () => clear(report) }, 'Close')));
  }

  loadOpenings().then((db) => { openings = db; }).catch(() => {});
  renderSetup();
  if (g) {
    board.flip(g.color);
    if (!g.result && !g.pending && g.say?.title === 'Let me look at that…') takeBack('I had not finished looking at your last move, so I took it back. Please play it again.'); // left mid-analysis
    else { render(); resume(); }
  } else render();

  return () => {
    alive = false; ticket++; busy = false; if (g) g.pre = null;
    engine.stop(); globalThis.speechSynthesis?.cancel(); status.destroy(); board.destroy();
  };
}
